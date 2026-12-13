import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarPlus, ChevronLeft, ChevronRight, ShoppingCart, Sparkles } from 'lucide-react';
import { useDocumentTitle } from '../utils/useDocumentTitle';
import { getColors, spacing, borderRadius } from '../colors';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../components/Toast';
import Button from '../components/Button';
import EmptyState from '../components/EmptyState';
import LoadingSpinner from '../components/LoadingSpinner';
import { getExpiringRecipes, getItems } from '../api';
import { getMealTimes, type MealTimes } from '../mealplanApi';
import {
  mealPlanToShoppingList,
  type MealPlanEntry, type MealSlot, type PlanGap,
} from '../mealplanApi';
import type { Features } from '../api';
import type { User } from '../types';
import * as format from '../utils/format';
import { apiErrorMessage } from '../utils/apiError';
import { parseLocalDate, toLocalISODate } from '../utils/dateUtils';
import { addDays, groupByDate, monthGrid, pickOpenDay, shiftAnchor, startOfWeek, weekDays, type DragPayload, type PlannerView } from '../utils/mealplan';
import { useMealPlan } from '../hooks/useMealPlan';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { AddMealModal } from '../components/mealplan/AddMealModal';
import { ExportModal } from '../components/mealplan/ExportModal';
import { ReminderModal } from '../components/mealplan/ReminderModal';
import { DayPanel } from '../components/mealplan/DayPanel';
import { IdeaReview } from '../components/mealplan/IdeaReview';
import { WeekStrip } from '../components/mealplan/WeekStrip';
import { PlaceMealModal } from '../components/mealplan/PlaceMealModal';
import { PlanBanner } from '../components/mealplan/PlanBanner';
import { UseFirstRail, type RailIdea, type RailItem } from '../components/mealplan/UseFirstRail';
import ChoicePopover from '../components/ChoicePopover';

interface Props {
  currentUser?: User | null;
}

const DEFAULT_TIMES: MealTimes = { breakfast: '08:00', lunch: '12:30', dinner: '18:30', snack: '15:30' };

/** An hour before the meal, never before midnight. */
function suggestReminderTime(mealTime: string): string {
  const [h, m] = mealTime.split(':').map(Number);
  const mins = Math.max(0, h * 60 + m - 60);
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

/** What the "Move to…" / "Add to…" picker is about to do. */
type Placing =
  | { kind: 'move'; entry: MealPlanEntry }
  | { kind: 'idea'; idea: RailIdea };

export function MealPlanPage({ currentUser }: Props) {
  useDocumentTitle("Meal plan");
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const toast = useToast();
  const plan = useMealPlan();
  const { view, anchor, entries, loading, busy, ghosts, gaps, plans, strategy } = plan;

  const [railItems, setRailItems] = useState<RailItem[]>([]);
  const [railIdeas, setRailIdeas] = useState<RailIdea[]>([]);
  // Hosted's ways in from outside the planner (a weekly email's community recipe, a receipt's "Plan meals with these")
  // need its community library and receipt reading; Core has neither, so the planner always starts on its own.
  const freshIdeas = false;
  const [adding, setAdding] = useState<{ date: string; slot: MealSlot } | null>(null);
  const [placing, setPlacing] = useState<Placing | null>(null);
  const [exporting, setExporting] = useState(false);
  const [reminding, setReminding] = useState<MealPlanEntry | null>(null);
  // Research wave 2: a recipe meal asks whether to take what it used out of the pantry (counted as used in time).
  const [askCook, setAskCook] = useState<MealPlanEntry | null>(null);
  const [mealTimes, setMealTimesState] = useState<MealTimes | null>(null);
  // The day the person asked for (null = today, or the week's first day). What is SHOWN is pickOpenDay of this.
  const [openIso, setOpenIso] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const lastGhostCount = useRef(0);
  // Set by Keep all: when the ideas are gone, the open day moves to the first day that got a meal.
  const afterKeepAll = useRef<string | null>(null);

  useEffect(() => { getMealTimes().then(setMealTimesState).catch(() => setMealTimesState(null)); }, []);

  // The Use first rail: what is best used soon, and recipes that use it. Failing quietly is fine: the board works without it.
  useEffect(() => {
    let off = false;
    // The list API orders by last edit, so asking it for 8 gave the 8 most recently touched, not the 8 soonest
    // (2026-11-29: the rail read 5, 5, 3, 4, 7, 2 days). Take the expiring set, soonest first, then 8.
    getItems({ expiry: 'expiring' }, null, 100, 0)
      .then((res) => {
        const list = (Array.isArray(res) ? res : (res as { items?: RailItem[] }).items ?? []) as RailItem[];
        const soonest = [...list].sort((a, b) => (a.expiry_date ?? '9999').localeCompare(b.expiry_date ?? '9999'));
        if (!off) setRailItems(soonest.slice(0, 8));
      }).catch(() => { if (!off) setRailItems([]); });
    getExpiringRecipes(6)
      .then((res) => {
        const rows = ((res as unknown as { recipes?: { id: string; name: string; servings?: number | null }[] }).recipes ?? []);
        if (!off) setRailIdeas(rows.map((r) => ({ id: String(r.id), name: r.name, servings: r.servings ?? null })));
      }).catch(() => { if (!off) setRailIdeas([]); });
    return () => { off = true; };
  }, []);

  const todayIso = toLocalISODate(new Date());
  const days = view === 'week' ? weekDays(anchor) : monthGrid(anchor);
  const weekIsos = useMemo(() => weekDays(anchor).map(toLocalISODate), [anchor]);
  const byDate = useMemo(() => groupByDate(entries), [entries]);
  // Polish wave 2, S4: seven columns do not fit a phone, so under 640px the month is a list of the days that have
  // meals, plus today so there is always somewhere to add one. Tablets and up keep the grid.
  const narrow = useMediaQuery('(max-width: 639px)');
  const shownIso = pickOpenDay(weekIsos, openIso, todayIso);

  // Ideas appear (0 to some): show the review list. They are all gone (kept, dismissed or cleared): back to the day.
  useEffect(() => {
    const before = lastGhostCount.current;
    lastGhostCount.current = ghosts.length;
    if (before === 0 && ghosts.length > 0) setReviewing(true);
    if (ghosts.length === 0) {
      setReviewing(false);
      if (afterKeepAll.current) { setOpenIso(afterKeepAll.current); afterKeepAll.current = null; }
    }
  }, [ghosts.length]);
  const week = useMemo(() => ({ start: weekIsos[0], end: weekIsos[6] }), [weekIsos]);
  const month = useMemo(() => {
    const g = monthGrid(anchor);
    return { start: toLocalISODate(g[0]), end: toLocalISODate(g[g.length - 1]) };
  }, [anchor]);

  const title = view === 'week'
    ? `${format.date(days[0], { month: 'short', day: 'numeric' })} – ${format.date(days[6], { month: 'short', day: 'numeric' })}`
    : format.date(anchor, { month: 'long', year: 'numeric' });

  const nothingPlanned = !loading && entries.length === 0 && ghosts.length === 0;

  // ── actions ────────────────────────────────────────────────────────────────

  const onDrop = (payload: DragPayload, date: string, slot: MealSlot) => {
    if (payload.kind === 'entry') { void plan.move(payload.id, date, slot); return; }
    void plan.add({ plan_date: date, slot, recipe_id: payload.recipe_id, title: payload.title, servings: payload.servings }).catch(() => undefined);
  };

  const confirmPlacing = (date: string, slot: MealSlot) => {
    const p = placing;
    setPlacing(null);
    if (!p) return;
    if (p.kind === 'move') { void plan.move(p.entry.id, date, slot); return; }
    const idea = p.idea;
    void plan.add({ plan_date: date, slot, recipe_id: idea.id, title: idea.name, servings: idea.servings }).catch(() => undefined);
  };

  const addMissingToShopping = async () => {
    plan.setBusy(true);
    try {
      const res = await mealPlanToShoppingList(plan.range.start, plan.range.end);
      const added = res.added === 1 ? 'Added 1 item to your shopping list' : `Added ${res.added} items to your shopping list`;
      if (res.failed) toast.warning(`${added}. Some couldn't be added; try again.`);
      else if (res.added) toast.success(added);
      else if (res.already_on_list) toast.info("Everything missing is already on your shopping list.");
      else toast.success("Nothing to add, you have everything planned.");
    } catch (err) {
      toast.error(apiErrorMessage(err, "We couldn't update the shopping list. Try again."));
    } finally {
      plan.setBusy(false);
    }
  };

  /** Previous and Next: a week (or month) at a time. In week view the same weekday stays open. */
  const step = (direction: 1 | -1) => {
    afterKeepAll.current = null;
    if (view === 'week') setOpenIso(toLocalISODate(addDays(parseLocalDate(shownIso), 7 * direction)));
    plan.setAnchor(shiftAnchor(view, anchor, direction));
  };

  /** Plan my week: whatever it found replaces what was waiting, so show the list again (an empty result shows no list). */
  const planIdeas = () => plan.planWeek().then(() => setReviewing(true));

  const keepAll = () => {
    const first = ghosts.map((g) => g.plan_date).sort()[0] ?? null;
    afterKeepAll.current = first;
    void plan.keepAll();
  };

  const placeWhat = placing?.kind === 'move' ? placing.entry.title : placing?.idea.name ?? '';
  const placeDefault = placing?.kind === 'move' ? { date: placing.entry.plan_date, slot: placing.entry.slot } : { date: weekIsos.includes(todayIso) ? todayIso : weekIsos[0], slot: 'dinner' as MealSlot };

  return (
    <div style={{ padding: spacing.xl, display: 'flex', flexDirection: 'column', gap: spacing.lg }}>
      <div>
        <h1 style={{ margin: 0, fontSize: '28px', fontWeight: 'bold', color: colors.textPrimary }}>Meal plan</h1>
        <div aria-live="polite" style={{ color: colors.textSecondary, fontSize: '15px', marginTop: '2px' }}>{title}</div>
      </div>
      {/* Controls sit BELOW the title, not beside it: the app's top bar (bell + pantry switcher) is fixed to the
          top-right and covered the buttons when they shared the title's row. */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }}>
        {/* One amber button on this bar: Plan my week (polish audit #13, 2026-11-29). The rest are neutral. */}
        <div role="group" aria-label="Calendar view" style={{ display: 'flex', gap: '2px', padding: '3px', borderRadius: borderRadius.lg, border: `1px solid ${colors.borderDark}`, background: colors.card }}>
          {(['week', 'month'] as PlannerView[]).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => plan.setView(v)}
              style={{ minHeight: '34px', padding: '0 14px', border: 0, borderRadius: borderRadius.md, cursor: 'pointer', font: 'inherit', fontWeight: 600,
                background: view === v ? colors.cardHover : 'transparent', color: view === v ? colors.textPrimary : colors.textSecondary,
                boxShadow: view === v ? `inset 0 0 0 1px ${colors.borderDark}` : 'none' }}>
              {(({"label": "Calendar view", "month": "Month", "week": "Week"}) as Record<string, string>)[String(v)] ?? ''}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '2px' }}>
          <Button variant="ghost" aria-label="Previous" title="Previous" icon={<ChevronLeft size={16} aria-hidden="true" />} onClick={() => step(-1)} />
          <Button variant="ghost" onClick={() => { afterKeepAll.current = null; plan.setAnchor(new Date()); setOpenIso(todayIso); }}>Today</Button>
          <Button variant="ghost" aria-label="Next" title="Next" icon={<ChevronRight size={16} aria-hidden="true" />} onClick={() => step(1)} />
        </div>
        <Button variant="ghost" icon={<CalendarPlus size={16} aria-hidden="true" />} onClick={() => setExporting(true)}>Export</Button>
        {/* With the other week actions, not alone under the plan (design pass 2026-12-03). */}
        <Button variant="ghost" disabled={busy || entries.length === 0} icon={<ShoppingCart size={16} aria-hidden="true" />} onClick={() => void addMissingToShopping()}>Add missing to list</Button>
        {view === 'week' && (
          <Button icon={<Sparkles size={16} aria-hidden="true" />} disabled={busy} onClick={() => void planIdeas()}>Plan my week</Button>
        )}
      </div>

      {view === 'week' && (
        <PlanBanner
          ideas={ghosts.length}
          gaps={gaps.length}
          reviewing={reviewing}
          busy={busy}
          onReview={() => setReviewing(true)}
        />
      )}

      {loading ? <LoadingSpinner /> : (
        <>
          {nothingPlanned && (
            <EmptyState size="sm" illustration="plate" title="Nothing planned yet" body="Add a meal to a day, or let us suggest a week built around what's about to expire."
              action={view === 'week' ? <Button icon={<Sparkles size={16} aria-hidden="true" />} onClick={() => void planIdeas()}>Plan my week</Button> : undefined} />
          )}

          {view === 'week' ? (
            <>
              <WeekStrip
                days={days}
                entries={entries}
                ghosts={ghosts}
                openIso={shownIso}
                todayIso={todayIso}
                freshDates={plan.fresh.dates}
                onOpen={(iso) => { afterKeepAll.current = null; setOpenIso(iso); setReviewing(false); }}
                onDrop={onDrop}
              />
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing.lg, alignItems: 'flex-start' }}>
                <div style={{ flex: '3 1 480px', minWidth: 0 }}>
                  {reviewing && ghosts.length > 0 ? (
                    <IdeaReview
                      ghosts={ghosts}
                      plans={plans}
                      strategy={strategy}
                      busy={busy}
                      onStrategy={plan.switchStrategy}
                      onKeep={(k) => { afterKeepAll.current = null; void plan.keep(k); }}
                      onSwap={plan.swap}
                      onDismiss={(k) => { afterKeepAll.current = null; plan.dismiss(k); }}
                      onKeepAll={keepAll}
                      onClear={() => { afterKeepAll.current = null; plan.clear(); }}
                    />
                  ) : (
                    <DayPanel
                      iso={shownIso}
                      isToday={shownIso === todayIso}
                      entries={byDate[shownIso] ?? []}
                      allEntries={entries}
                      ghosts={ghosts}
                      busy={busy}
                      freshIds={plan.fresh.ids}
                      freshDates={plan.fresh.dates}
                      justCooked={plan.justCooked}
                      onAdd={(date, slot) => setAdding({ date, slot })}
                      onDrop={onDrop}
                      onCook={(e) => (e.recipe_id && !e.leftover_of ? setAskCook(e) : void plan.cook(e))}  /* leftovers were taken out with their meal */
                      onMove={(e) => setPlacing({ kind: 'move', entry: e })}
                      onRemove={(e) => void plan.remove(e)}
                      onLeftovers={(e) => void plan.leftovers(e)}
                      onReminder={setReminding}
                      onKeep={(k) => { afterKeepAll.current = null; void plan.keep(k); }}
                      onSwap={plan.swap}
                      onDismiss={(k) => { afterKeepAll.current = null; plan.dismiss(k); }}
                    />
                  )}
                </div>
                <div style={{ flex: '1 1 200px', minWidth: 180 }}>
                  <UseFirstRail items={railItems} ideas={railIdeas} justBought={freshIdeas} onPickIdea={(idea) => setPlacing({ kind: 'idea', idea })} />
                </div>
              </div>
            </>
          ) : narrow ? (
            <ul aria-label="Month" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {days
                .filter((d) => d.getMonth() === anchor.getMonth())
                .filter((d) => { const iso = toLocalISODate(d); return iso === todayIso || (byDate[iso]?.length ?? 0) > 0; })
                .map((d) => {
                  const iso = toLocalISODate(d);
                  const items = byDate[iso] ?? [];
                  const isToday = iso === todayIso;
                  return (
                    <li key={iso} style={{ display: 'flex', alignItems: 'stretch', gap: 8, borderRadius: borderRadius.lg, background: colors.card,
                      border: `${isToday ? 2 : 1}px solid ${isToday ? colors.primary : colors.border}` }}>
                      <button type="button" onClick={() => { afterKeepAll.current = null; plan.setAnchor(parseLocalDate(iso)); plan.setView('week'); setOpenIso(iso); }}
                        aria-label={format.date(d, { weekday: 'long', month: 'long', day: 'numeric' })}
                        style={{ flex: 1, minWidth: 0, minHeight: 44, textAlign: 'left', cursor: 'pointer', font: 'inherit', background: 'none', border: 'none',
                          color: colors.textPrimary, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span style={{ fontSize: 13, fontWeight: isToday ? 700 : 600, color: colors.textSecondary }}>{format.date(d, { weekday: 'short', month: 'long', day: 'numeric' })}</span>
                        {items.length === 0
                          ? <span style={{ fontSize: 14, color: colors.textSecondary }}>Nothing planned</span>
                          : items.map((e) => <span key={e.id} style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.title}</span>)}
                      </button>
                      {isToday && (
                        <div style={{ display: 'flex', alignItems: 'center', paddingRight: 8 }}>
                          <Button variant="ghost" onClick={() => setAdding({ date: iso, slot: 'dinner' })}>Add</Button>
                        </div>
                      )}
                    </li>
                  );
                })}
            </ul>
          ) : (
            <>
              <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: '6px', textAlign: 'center', fontSize: '12px', fontWeight: 700, color: colors.textSecondary }}>
                {weekDays(startOfWeek(anchor)).map((d) => <div key={d.getDay()}>{format.date(d, { weekday: 'short' })}</div>)}
              </div>
              <div style={{ display: 'grid', gap: '6px', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
                {days.map((d) => {
                  const iso = toLocalISODate(d);
                  const items = byDate[iso] ?? [];
                  const outside = d.getMonth() !== anchor.getMonth();
                  const isToday = iso === todayIso;
                  return (
                    <button key={iso} type="button" onClick={() => { afterKeepAll.current = null; plan.setAnchor(parseLocalDate(iso)); plan.setView('week'); setOpenIso(iso); }}
                      aria-label={format.date(d, { weekday: 'long', month: 'long', day: 'numeric' })}
                      style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 4, minHeight: 104, padding: 8, minWidth: 0, font: 'inherit',
                        borderRadius: borderRadius.lg, background: colors.card, color: colors.textPrimary,
                        border: `${isToday ? 2 : 1}px solid ${isToday ? colors.primary : colors.border}`, opacity: outside ? 0.55 : 1 }}>
                      <span style={{ fontSize: 12, fontWeight: isToday ? 800 : 600, color: colors.textSecondary }}>{d.getDate()}</span>
                      {items.slice(0, 3).map((e) => (
                        <span key={e.id} style={{ padding: '2px 6px', borderRadius: 6, fontSize: 12, background: colors.accentBg, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.title}</span>
                      ))}
                      {items.length > 3 && <span style={{ fontSize: 12, color: colors.textSecondary }}>{((items.length - 3) === 1 ? `+${items.length - 3} more` : `+${items.length - 3} more`)}</span>}
                    </button>
                  );
                })}
              </div>
            </>
          )}

        </>
      )}

      <AddMealModal
        open={!!adding}
        date={adding?.date ?? todayIso}
        slot={adding?.slot ?? 'dinner'}
        onClose={() => setAdding(null)}
        onAdd={plan.add}
      />

      <PlaceMealModal
        open={!!placing}
        what={placeWhat}
        days={weekIsos}
        defaultDate={placeDefault.date}
        defaultSlot={placeDefault.slot}
        confirmLabel={placing?.kind === 'move' ? "Move" : "Add to plan"}
        onConfirm={confirmPlacing}
        onClose={() => setPlacing(null)}
      />

      <ReminderModal
        entry={reminding}
        suggestedTime={suggestReminderTime(mealTimes?.[reminding?.slot ?? 'dinner'] ?? DEFAULT_TIMES[reminding?.slot ?? 'dinner'])}
        onSave={(e, cue, time) => { setReminding(null); void plan.setReminder(e, cue, time); }}
        onClose={() => setReminding(null)}
      />

      {askCook && (
        <ChoicePopover
          colors={colors}
          title="Take what you used out of the pantry?"
          subtitle="Whatever you take out counts as used in time this week."
          options={[
            { label: "Yes, take it out", onSelect: () => { const e = askCook; setAskCook(null); void plan.cook(e, true); } },
            { label: "Just mark it cooked", onSelect: () => { const e = askCook; setAskCook(null); void plan.cook(e, false); } },
          ]}
          onDismiss={() => setAskCook(null)}
        />
      )}

      <ExportModal open={exporting} week={week} month={month} onClose={() => setExporting(false)} />
    </div>
  );
}

