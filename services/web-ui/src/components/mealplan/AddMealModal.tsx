import { useEffect, useMemo, useState } from 'react';
import { Modal } from '../Modal';
import Button from '../Button';
import { useTheme } from '../../context/ThemeContext';
import { getColors, spacing, borderRadius } from '../../colors';
import { getRecipes } from '../../api';
import { MEAL_SLOTS, type MealSlot, type NewMealEntry } from '../../mealplanApi';
import * as format from '../../utils/format';
import { parseLocalDate } from '../../utils/dateUtils';

interface PickerRecipe {
  id: string | number;
  name: string;
  total_time?: number;
  servings?: number;
}

interface Props {
  open: boolean;
  date: string;          // YYYY-MM-DD
  slot: MealSlot;
  onClose: () => void;
  onAdd: (entry: NewMealEntry) => Promise<void>;
}

export function AddMealModal({ open, date, slot: initialSlot, onClose, onAdd }: Props) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [slot, setSlot] = useState<MealSlot>(initialSlot);
  const [query, setQuery] = useState('');
  const [note, setNote] = useState('');
  const [recipes, setRecipes] = useState<PickerRecipe[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (open) { setSlot(initialSlot); setQuery(''); setNote(''); } }, [open, initialSlot]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadFailed(false);
    getRecipes(200, 0, 'name', 'asc')
      .then((res) => { if (!cancelled) setRecipes((res as unknown as { recipes: PickerRecipe[] }).recipes ?? []); })
      .catch(() => { if (!cancelled) setLoadFailed(true); });
    return () => { cancelled = true; };
  }, [open]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? recipes.filter((r) => r.name.toLowerCase().includes(q)) : recipes;
  }, [recipes, query]);

  const run = async (entry: NewMealEntry) => {
    setBusy(true);
    try { await onAdd(entry); onClose(); } finally { setBusy(false); }
  };

  const input = {
    width: '100%', boxSizing: 'border-box' as const, minHeight: '44px', padding: '0 14px', fontSize: '15px',
    borderRadius: borderRadius.lg, border: `1.5px solid ${colors.borderDark}`, background: colors.card, color: colors.textPrimary,
  };

  return (
    <Modal isOpen={open} onClose={onClose} title="Add a meal" width="560px">
      <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.md }}>
        <div style={{ color: colors.textSecondary, fontSize: '13px' }}>
          {format.date(parseLocalDate(date), { weekday: 'long', month: 'long', day: 'numeric' })}
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', fontWeight: 600, color: colors.textSecondary }}>
          {"Meal"}
          <select value={slot} onChange={(e) => setSlot(e.target.value as MealSlot)} style={input}>
            {MEAL_SLOTS.map((s) => <option key={s} value={s}>{(({"breakfast": "Breakfast", "dinner": "Dinner", "lunch": "Lunch", "snack": "Snack"}) as Record<string, string>)[String(s)] ?? ''}</option>)}
          </select>
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', fontWeight: 600, color: colors.textSecondary }}>
          {"Search your recipes"}
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} style={input} />
        </label>

        <div style={{ maxHeight: '260px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {loadFailed && <div role="alert" style={{ color: colors.danger, fontSize: '14px' }}>We couldn't load your recipes. Try again in a moment.</div>}
          {!loadFailed && shown.length === 0 && <div style={{ color: colors.textSecondary, fontSize: '14px' }}>No recipes match.</div>}
          {shown.map((r) => (
            <div key={String(r.id)} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 12px', borderRadius: borderRadius.lg, border: `1px solid ${colors.border}`, background: colors.card }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, color: colors.textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</div>
                {r.total_time ? <div style={{ fontSize: '12px', color: colors.textSecondary }}>{`${r.total_time} min`}</div> : null}
              </div>
              <Button size="md" disabled={busy} onClick={() => run({ plan_date: date, slot, recipe_id: String(r.id) })}>Add</Button>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => { e.preventDefault(); if (note.trim()) void run({ plan_date: date, slot, title: note.trim() }); }}
          style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', fontWeight: 600, color: colors.textSecondary }}>
            {"Or just type a note"}
            <input value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} placeholder="Leftovers, takeout, dinner at Sam's" style={input} />
          </label>
          <div style={{ display: 'flex', gap: spacing.sm, flexWrap: 'wrap' }}>
            <Button type="submit" variant="secondary" disabled={busy || !note.trim()}>Add note</Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
