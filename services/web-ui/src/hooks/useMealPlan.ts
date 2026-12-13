import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '../components/Toast';
import {
  createMealEntriesBulk, createMealEntry, deleteMealEntry, getMealPlan, markMealCooked,
  planLeftovers, suggestMealPlans, updateMealEntry,
  type MealPlanEntry, type MealSlot, type NewMealEntry, type PlanGap, type PlanKey, type SuggestedPlan,
} from '../mealplanApi';
import { apiErrorMessage } from '../utils/apiError';
import { parseLocalDate, toLocalISODate } from '../utils/dateUtils';
import {
  ghostCurrent, ghostsFromPlan, ghostToEntry, openGaps, rangeFor, removeGhost, startOfWeek, swapGhost,
  type Ghost, type PlannerView,
} from '../utils/mealplan';

const MOTION_MS = 1500;

/**
 * Everything the meal plan board does, kept out of the JSX so it can be tested.
 *
 * Rules this hook enforces:
 *  - A ghost suggestion is client state. NOTHING is written to the server until the person keeps it.
 *  - A move, cook or remove is optimistic and ROLLS BACK with a kind message if the server refuses.
 *  - "Just arrived" and "just cooked" markers are set only by the person's own action (never by loading or
 *    paging) and clear themselves, so a later render or remount never replays a motion.
 */
export function useMealPlan() {
  const toast = useToast();

  const [view, setView] = useState<PlannerView>('week');
  const [anchor, setAnchor] = useState<Date>(() => new Date());
  const [entries, setEntries] = useState<MealPlanEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [plans, setPlans] = useState<SuggestedPlan[]>([]);
  const [strategy, setStrategy] = useState<PlanKey>('use_it_up');
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const [gaps, setGaps] = useState<PlanGap[]>([]);

  const [fresh, setFresh] = useState<{ ids: Set<string>; dates: Set<string> }>({ ids: new Set(), dates: new Set() });
  const [justCooked, setJustCooked] = useState<string | null>(null);
  const announce = useRef(false);
  const seen = useRef<Set<string>>(new Set());
  const entriesRef = useRef<MealPlanEntry[]>([]);
  entriesRef.current = entries;

  const range = useMemo(() => rangeFor(view, anchor), [view, anchor]);
  const weekStart = useMemo(() => toLocalISODate(startOfWeek(anchor)), [anchor]);

  const load = useCallback(async () => {
    try {
      const list = await getMealPlan(range.start, range.end);
      if (announce.current) {
        announce.current = false;
        const added = list.filter((e) => !seen.current.has(e.id));
        if (added.length) {
          setFresh({ ids: new Set(added.map((e) => e.id)), dates: new Set(added.map((e) => e.plan_date)) });
          setTimeout(() => setFresh({ ids: new Set(), dates: new Set() }), MOTION_MS);
        }
      }
      seen.current = new Set(list.map((e) => e.id));
      setEntries(list);
    } catch {
      toast.error("We couldn't load your meal plan. Try again in a moment.");
    } finally {
      setLoading(false);
    }
    // toast and t are stable enough; refetch only when the visible range changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.start, range.end]);

  useEffect(() => { setLoading(true); void load(); }, [load]);

  // Ghosts belong to the week they were planned for; leaving that week clears them.
  const ghostWeek = useRef<string | null>(null);
  useEffect(() => {
    if (ghostWeek.current && ghostWeek.current !== weekStart) { setGhosts([]); setGaps([]); setPlans([]); ghostWeek.current = null; }
  }, [weekStart]);

  const reload = useCallback(async (arrived: boolean) => {
    if (arrived) announce.current = true;
    await load();
  }, [load]);

  // ── real entries ──────────────────────────────────────────────────────────

  const add = useCallback(async (entry: NewMealEntry) => {
    try {
      await createMealEntry(entry);
      toast.success("Meal added");
      await reload(true);
    } catch (err) {
      toast.error(apiErrorMessage(err, "We couldn't add the meal. Try again."));
      throw err;
    }
  }, [reload, toast]);

  const move = useCallback(async (id: string, plan_date: string, slot: MealSlot) => {
    const before = entriesRef.current;
    const current = before.find((e) => e.id === id);
    if (!current || (current.plan_date === plan_date && current.slot === slot)) return;
    setEntries(before.map((e) => (e.id === id ? { ...e, plan_date, slot } : e)));
    try {
      await updateMealEntry(id, { plan_date, slot });
      setFresh({ ids: new Set([id]), dates: new Set([plan_date]) });
      setTimeout(() => setFresh({ ids: new Set(), dates: new Set() }), MOTION_MS);
    } catch (err) {
      setEntries(before); // snap back to where it was
      toast.error(apiErrorMessage(err, "We couldn't move that meal. Try again."));
    }
  }, [toast]);

  /** `takeOut`: also take what the recipe used out of the pantry, which counts each as used in time this week. */
  const cook = useCallback(async (e: MealPlanEntry, takeOut = false) => {
    try {
      const done = await markMealCooked(e.id, takeOut);
      const n = done?.deducted?.length ?? 0;
      if (takeOut && done?.pantry_unreachable) toast.warning("Marked cooked. The pantry couldn't be reached, so nothing was taken out.");
      else if (takeOut && done?.failed) toast.warning("Marked cooked. Some things couldn't be taken out of the pantry.");
      else toast.success(takeOut && n > 0 ? (n === 1 ? `Cooked. 1 thing taken out of the pantry, counted as used in time.` : `Cooked. ${n} things taken out of the pantry, counted as used in time.`) : "Marked cooked");
      setJustCooked(e.id);
      setTimeout(() => setJustCooked(null), MOTION_MS);
      await reload(false);
    } catch {
      toast.error("We couldn't mark that as cooked. Try again.");
    }
  }, [reload, toast]);

  /** Plans the leftovers of a meal (next day's lunch). One set per meal; the server says so, we say it kindly. */
  const leftovers = useCallback(async (e: MealPlanEntry) => {
    try {
      await planLeftovers(e.id, { title: `Leftovers: ${e.title}` });
      toast.success("Leftovers planned for the next day's lunch.");
      await reload(true);
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      toast.error(status === 409 ? "Leftovers are already planned for this meal." : "We couldn't plan the leftovers. Try again.");
    }
  }, [reload, toast]);

  /** Saves the if-then cue and the ONE reminder for a meal. Empty strings clear them. */
  const setReminder = useCallback(async (e: MealPlanEntry, cue: string, remind_time: string) => {
    try {
      await updateMealEntry(e.id, { cue, remind_time });
      toast.success(remind_time ? "Reminder set. It goes into your calendar download." : "Reminder removed.");
      await reload(false);
    } catch {
      toast.error("We couldn't save that reminder. Try again.");
    }
  }, [reload, toast]);

  const remove = useCallback(async (e: MealPlanEntry) => {
    try {
      await deleteMealEntry(e.id);
      toast.success("Meal removed");
      await reload(false);
    } catch {
      toast.error("We couldn't remove the meal. Try again.");
    }
  }, [reload, toast]);

  // ── ghosts (suggestions that are not saved) ───────────────────────────────

  /** Shows the chosen plan's picks for slots that are still empty. Returns how many ghosts and gaps that left. */
  const applyPlan = useCallback((list: SuggestedPlan[], key: PlanKey) => {
    const plan = list.find((p) => p.key === key) ?? list[0];
    if (!plan) { setGhosts([]); setGaps([]); return { ghosts: 0, gaps: 0, hadEntries: false }; }
    setStrategy(plan.key);
    const g = ghostsFromPlan(plan, entriesRef.current);
    const open = openGaps(plan, entriesRef.current);
    setGhosts(g);
    setGaps(open);
    return { ghosts: g.length, gaps: open.length, hadEntries: plan.entries.length > 0 };
  }, []);

  const planWeek = useCallback(async () => {
    // Plan from today or the week's first day, whichever is later: a dinner that already happened is not a plan.
    const today = toLocalISODate(new Date());
    const from = weekStart > today ? weekStart : today;
    const days = 7 - Math.round((parseLocalDate(from).getTime() - parseLocalDate(weekStart).getTime()) / 86_400_000);
    if (days < 1) { toast.info("That week is over. Go to this week or a later one to plan."); return; }
    setBusy(true);
    try {
      const list = await suggestMealPlans(from, days, ['dinner']);
      ghostWeek.current = weekStart;
      setPlans(list);
      const shown = applyPlan(list, strategy);
      // Never answer a tap with silence: say why nothing appeared.
      if (shown.ghosts === 0 && shown.gaps === 0) toast.info(shown.hadEntries ? "Every dinner this week already has a plan." : "Add a few recipes first and we'll build plans from them.");
    } catch {
      toast.error("We couldn't build plans just now. Try again.");
    } finally {
      setBusy(false);
    }
  }, [applyPlan, strategy, toast, weekStart]);

  const switchStrategy = useCallback((key: PlanKey) => applyPlan(plans, key), [applyPlan, plans]);

  const clear = useCallback(() => { setGhosts([]); setGaps([]); setPlans([]); ghostWeek.current = null; }, []);

  const swap = useCallback((key: string) => setGhosts((g) => swapGhost(g, key)), []);
  const dismiss = useCallback((key: string) => setGhosts((g) => removeGhost(g, key)), []);

  /** Core suggests only the household's own recipes, so a suggestion always names a recipe it already has. */
  const recipeIdFor = async (g: Ghost): Promise<string | null> => ghostCurrent(g).recipe_id;

  const keep = useCallback(async (key: string) => {
    const g = ghosts.find((x) => x.key === key);
    if (!g) return;
    setBusy(true);
    try {
      await createMealEntry(ghostToEntry(g, await recipeIdFor(g)));
      setGhosts((all) => removeGhost(all, key));
      await reload(true);
    } catch (err) {
      toast.error(apiErrorMessage(err, "We couldn't save the plan. Try again."));
    } finally {
      setBusy(false);
    }
    // recipeIdFor is a closure over stable imports only
  }, [ghosts, reload, toast]);

  const keepAll = useCallback(async () => {
    if (!ghosts.length) return;
    setBusy(true);
    try {
      const prepared: NewMealEntry[] = [];
      for (const g of ghosts) prepared.push(ghostToEntry(g, await recipeIdFor(g)));
      await createMealEntriesBulk(prepared); // all-or-nothing: on failure every ghost is still here
      toast.success("Plan saved");
      clear();
      await reload(true);
    } catch (err) {
      toast.error(apiErrorMessage(err, "We couldn't save the plan. Try again."));
    } finally {
      setBusy(false);
    }
  }, [ghosts, reload, clear, toast]);

  return {
    view, setView, anchor, setAnchor, range, weekStart,
    entries, loading, busy, setBusy,
    plans, strategy, ghosts, gaps,
    fresh, justCooked,
    load, reload, add, move, cook, remove, leftovers, setReminder,
    planWeek, switchStrategy, clear, swap, dismiss, keep, keepAll,
  };
}
