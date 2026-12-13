import { useState } from 'react';
import { useTheme } from '../../context/ThemeContext';
import { getColors, borderRadius } from '../../colors';
import { MEAL_SLOTS, type MealPlanEntry, type MealSlot } from '../../mealplanApi';
import * as format from '../../utils/format';
import { parseLocalDate } from '../../utils/dateUtils';
import { DRAG_TYPE, decodeDrag, slotKey, type DragPayload, type Ghost } from '../../utils/mealplan';
import MealRow from './MealRow';
import GhostCard from './GhostCard';

interface Props {
  iso: string;
  isToday: boolean;
  /** This day's meals. */
  entries: MealPlanEntry[];
  /** Every loaded meal, only to know which meals already have leftovers planned. */
  allEntries: MealPlanEntry[];
  ghosts: Ghost[];
  busy: boolean;
  freshIds: Set<string>;
  freshDates: Set<string>;
  justCooked: string | null;
  onAdd: (date: string, slot: MealSlot) => void;
  onDrop: (payload: DragPayload, date: string, slot: MealSlot) => void;
  onCook: (e: MealPlanEntry) => void;
  onMove: (e: MealPlanEntry) => void;
  onRemove: (e: MealPlanEntry) => void;
  onLeftovers?: (e: MealPlanEntry) => void;
  onReminder?: (e: MealPlanEntry) => void;
  onKeep: (key: string) => void;
  onSwap: (key: string) => void;
  onDismiss: (key: string) => void;
}

const srOnly = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' } as const; // i18n-ignore: a CSS clip value, not copy

/**
 * The open day: Breakfast, Lunch, Dinner and Snack as roomy rows. Every meal in a slot shows (there is room), an
 * empty slot is a small "Add" link, and every row accepts a dropped meal or recipe idea: dropping ADDS, it never
 * replaces. A polite live region says the day and how many meals it holds when the day changes; focus never moves.
 */
export function DayPanel(p: Props) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [over, setOver] = useState<string | null>(null);

  const long = format.date(parseLocalDate(p.iso), { weekday: 'long', month: 'long', day: 'numeric' });
  const title = p.isToday ? `${long} · ${"Today".toLowerCase()}` : long;
  const short = format.date(parseLocalDate(p.iso), { month: 'long', day: 'numeric' });

  const dropHandlers = (slot: MealSlot) => {
    const key = slotKey(p.iso, slot);
    return {
      onDragOver: (ev: React.DragEvent) => {
        if (!Array.from(ev.dataTransfer.types).includes(DRAG_TYPE)) return;
        ev.preventDefault();
        setOver(key);
      },
      onDragLeave: () => setOver((o) => (o === key ? null : o)),
      onDrop: (ev: React.DragEvent) => {
        const payload = decodeDrag(ev.dataTransfer.getData(DRAG_TYPE));
        setOver(null);
        if (payload) { ev.preventDefault(); p.onDrop(payload, p.iso, slot); }
      },
    };
  };

  return (
    <section role="region" aria-label={title} className={p.freshDates.has(p.iso) ? 'pp-day-warm' : undefined}
      style={{ padding: 16, borderRadius: borderRadius.lg, background: colors.card, border: `1px solid ${colors.border}` /* today is marked on the day strip and in the title (design pass 2026-12-03) */, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <span aria-live="polite" style={srOnly}>{((p.entries.length) === 1 ? `${long}: ${p.entries.length} meal` : `${long}: ${p.entries.length} meals`)}</span>
      <h2 style={{ margin: 0, fontSize: 18, color: colors.textPrimary }}>{title}</h2>
      {MEAL_SLOTS.map((slot) => {
        const key = slotKey(p.iso, slot);
        const meals = p.entries.filter((e) => e.slot === slot);
        const ghost = p.ghosts.find((g) => g.key === key);
        const addLabel = `Add ${(({"breakfast": "Breakfast", "dinner": "Dinner", "lunch": "Lunch", "snack": "Snack"}) as Record<string, string>)[String(slot)] ?? ''} on ${short}`;
        const hot = over === key;
        const link = {
          border: 'none', background: 'transparent', cursor: 'pointer', color: colors.textSecondary, font: 'inherit', padding: '6px 4px', minHeight: 32, textAlign: 'left',
        } as const;
        return (
          <div key={slot} data-testid={`slot-${key}`} {...dropHandlers(slot)}
            style={{ display: 'grid', gridTemplateColumns: '88px minmax(0, 1fr)', gap: 10, alignItems: 'start', borderRadius: borderRadius.md, outline: hot ? `2px dashed ${colors.primary}` : 'none', outlineOffset: 2 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: colors.textSecondary, paddingTop: slot === 'dinner' && meals.length > 0 ? 14 : 8 }}>{(({"breakfast": "Breakfast", "dinner": "Dinner", "lunch": "Lunch", "snack": "Snack"}) as Record<string, string>)[String(slot)] ?? ''}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
              {meals.map((e) => (
                <MealRow key={e.id} entry={e} large={slot === 'dinner'} arrived={p.freshIds.has(e.id)} justCooked={p.justCooked === e.id}
                  hasLeftovers={p.allEntries.some((x) => x.leftover_of === e.id)}
                  onCook={p.onCook} onMove={p.onMove} onRemove={p.onRemove} onLeftovers={p.onLeftovers} onReminder={p.onReminder} />
              ))}
              {ghost && <GhostCard ghost={ghost} busy={p.busy} onKeep={p.onKeep} onSwap={p.onSwap} onDismiss={p.onDismiss} />}
              {meals.length === 0 && !ghost && (
                <button type="button" onClick={() => p.onAdd(p.iso, slot)} aria-label={addLabel} title={addLabel}
                  style={{ ...link, fontSize: slot === 'dinner' ? 14 : 13, fontWeight: slot === 'dinner' ? 600 : 400, minHeight: slot === 'dinner' ? 40 : 32 }}>
                  Add
                </button>
              )}
              {meals.length > 0 && (
                <button type="button" onClick={() => p.onAdd(p.iso, slot)} aria-label={addLabel} title={addLabel} style={{ ...link, fontSize: 12 }}>
                  {`Add another ${(({"breakfast": "Breakfast", "dinner": "Dinner", "lunch": "Lunch", "snack": "Snack"}) as Record<string, string>)[String(slot)] ?? ''.toLowerCase()}`}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}

export default DayPanel;
