import { Check, Repeat, X } from 'lucide-react';
import Button from '../Button';
import Select from '../Select';
import { useTheme } from '../../context/ThemeContext';
import { getColors, borderRadius } from '../../colors';
import type { PlanKey, SuggestedPlan } from '../../mealplanApi';
import * as format from '../../utils/format';
import { parseLocalDate } from '../../utils/dateUtils';
import { ghostCurrent, type Ghost } from '../../utils/mealplan';

interface Props {
  ghosts: Ghost[];
  plans: SuggestedPlan[];
  strategy: PlanKey;
  busy: boolean;
  onStrategy: (key: PlanKey) => void;
  onKeep: (key: string) => void;
  onSwap: (key: string) => void;
  onDismiss: (key: string) => void;
  onKeepAll: () => void;
  onClear: () => void;
}

/**
 * "Plan my week" ideas as one list: decide row by row, or keep everything in one tap. Nothing is saved until
 * Keep or Keep all. Keep all and Clear stay in the header so they are always in reach.
 */
export function IdeaReview({ ghosts, plans, strategy, busy, onStrategy, onKeep, onSwap, onDismiss, onKeepAll, onClear }: Props) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const rows = [...ghosts].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const btn = {
    minHeight: 32, padding: '0 10px', border: `1px solid ${colors.border}`, background: colors.card, color: colors.textPrimary,
    cursor: 'pointer', borderRadius: borderRadius.sm, display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600,
  } as const;
  return (
    <section role="region" aria-label="Ideas for your week" data-testid="idea-review"
      style={{ padding: 16, borderRadius: borderRadius.lg, background: colors.card, border: `1px solid ${colors.border}`, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ position: 'sticky', top: 0, zIndex: 1, background: colors.card, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', paddingBottom: 8 }}>
        <h2 style={{ margin: 0, fontSize: 18, flex: '1 1 200px', color: colors.textPrimary }}>{((rows.length) === 1 ? `${rows.length} idea for your week` : `${rows.length} ideas for your week`)}</h2>
        {plans.length > 1 && (
          <Select aria-label="Plan style" value={strategy} onChange={(e) => onStrategy(e.target.value as PlanKey)} density="sm" style={{ minWidth: 170 }}>
            {plans.map((p) => <option key={p.key} value={p.key}>{p.title}</option>)}
          </Select>
        )}
        <Button size="sm" disabled={busy || rows.length === 0} onClick={onKeepAll}>Keep all</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onClear}>Clear</Button>
      </div>
      {rows.map((g) => {
        const c = ghostCurrent(g);
        const uses = c.reasons.map((r) => r.item).join(', ');
        const day = format.date(parseLocalDate(g.plan_date), { weekday: 'short', day: 'numeric' });
        return (
          <div key={g.key} data-testid="idea-row"
            style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', padding: '8px 0', borderTop: `1px solid ${colors.border}` }}>
            <div style={{ width: 64, fontWeight: 700, fontSize: 13, color: colors.textPrimary }}>{day}</div>
            <div style={{ flex: '1 1 200px', minWidth: 0 }}>
              <div data-testid="idea-title" style={{ fontWeight: 600, fontSize: 14, overflowWrap: 'anywhere', color: colors.textPrimary }}>{c.title}</div>
              <div style={{ fontSize: 12, color: colors.primary }}>
                {g.slot !== 'dinner' ? `${(({"breakfast": "Breakfast", "dinner": "Dinner", "lunch": "Lunch", "snack": "Snack"}) as Record<string, string>)[String(g.slot)] ?? ''} · ` : ''}
                {uses ? `uses ${uses}` : "an idea for this slot"}

              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" style={btn} disabled={busy} onClick={() => onKeep(g.key)} aria-label={`Keep ${c.title}`}>
                <Check size={13} aria-hidden="true" />Keep
              </button>
              {g.candidates.length > 1 && (
                <button type="button" style={btn} disabled={busy} onClick={() => onSwap(g.key)} aria-label={`Swap ${c.title} for another idea`}>
                  <Repeat size={13} aria-hidden="true" />Swap
                </button>
              )}
              <button type="button" style={{ ...btn, minWidth: 32, padding: 0, justifyContent: 'center' }} disabled={busy} onClick={() => onDismiss(g.key)} aria-label={`Dismiss ${c.title}`}>
                <X size={13} aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}

export default IdeaReview;
