import { useState } from 'react';
import { Check, AlertCircle, Plus, Minus, ShoppingCart } from 'lucide-react';
import { getColors, getFreshness } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { parseLocalDate } from '../../utils/dateUtils';
import * as format from '../../utils/format';
import type { IngredientRow, RowStatus } from './recipeDetailModel';

type Filter = 'all' | 'buy' | 'check';

interface Props {
  rows: IngredientRow[];
  colors: ReturnType<typeof getColors>;
  counts: { have: number; check: number; buy: number };
  adding: boolean;
  onAddToList: () => void;
}

const shortDate = (iso: string) => format.date(parseLocalDate(iso), { month: 'short', day: 'numeric' });

/**
 * The ingredient list (redesign 2026-12-03, the pick: option A's card). Every row says what to do about it: have
 * it, check it, or buy it. The note under a row names the pantry item it matched and its date when that matters. A
 * recipe never matched against the pantry shows plain rows with no status.
 */
export function RecipeIngredients({ rows, colors, counts, adding, onAddToList }: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const fresh = getFreshness(useTheme().isDark);
  const matched = rows.some(r => r.status !== 'unknown');
  const shown = rows.filter(r => filter === 'all' || r.status === filter);

  const tone: Record<RowStatus, { fg: string; bg: string }> = {
    have: { fg: colors.goodText, bg: fresh.fresh.bg },
    check: { fg: colors.warningText, bg: colors.warningBg },
    buy: { fg: colors.textTertiary, bg: 'transparent' },
    ignored: { fg: colors.textTertiary, bg: colors.background },
    unknown: { fg: colors.textTertiary, bg: 'transparent' },
  };

  const filters: { id: Filter; label: string; count?: number }[] = [
    { id: 'all', label: "All" },
    { id: 'buy', label: "To buy", count: counts.buy },
    { id: 'check', label: "To check", count: counts.check },
  ];

  const note = (r: IngredientRow): { text: string; color: string } | null => {
    if (r.expiry === 'expired' && r.pantryItem && r.expiryDate) return { text: `Your ${r.pantryItem} passed its date on ${shortDate(r.expiryDate)}`, color: colors.expiredText };
    if (r.expiry === 'soon' && r.pantryItem && r.expiryDate) return { text: `${r.pantryItem}, use by ${shortDate(r.expiryDate)}`, color: colors.warningText };
    if (r.pantryItem && (r.status === 'have' || r.status === 'check')) return { text: `You have ${r.pantryItem}`, color: colors.textTertiary };
    return null;
  };

  return (
    <section aria-labelledby="pp-rd-ing-h" style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 16, padding: '20px 20px 8px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
        <h2 id="pp-rd-ing-h" style={{ margin: 0, fontSize: 18, fontWeight: 600, color: colors.textPrimary }}>
          {"Ingredients"} <span style={{ color: colors.textTertiary, fontWeight: 400, fontVariantNumeric: 'tabular-nums' }}>{format.number(rows.length)}</span>
        </h2>
        {matched && (
          <div role="group" aria-label="Show" style={{ display: 'flex', background: colors.background, borderRadius: 10, padding: 3, fontSize: 13 }}>
            {filters.map(f => (
              <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}
                style={{ minHeight: 36, padding: '0 12px', borderRadius: 8, border: 0, cursor: 'pointer', fontSize: 13,
                  background: filter === f.id ? colors.cardHover : 'transparent', color: filter === f.id ? colors.textPrimary : colors.textTertiary,
                  fontWeight: filter === f.id ? 600 : 400, transition: 'background-color 150ms var(--ease-out), color 150ms var(--ease-out)' }}>
                {f.label}{f.count !== undefined && <span style={{ fontVariantNumeric: 'tabular-nums' }}> {format.number(f.count)}</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {shown.map(r => {
          const n = note(r);
          const c = tone[r.status];
          return (
            <li key={r.key} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 0', borderTop: `1px solid ${colors.border}` }}>
              {r.status !== 'unknown' && (
                <span aria-hidden="true" style={{ width: 28, height: 28, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: c.fg, background: c.bg, border: r.status === 'buy' ? `1.5px dashed ${colors.borderDark}` : 0 }}>
                  {r.status === 'have' && <Check size={16} />}
                  {r.status === 'check' && <AlertCircle size={16} />}
                  {r.status === 'buy' && <Plus size={16} />}
                  {r.status === 'ignored' && <Minus size={16} />}
                </span>
              )}
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span translate="no" style={{ fontSize: 16, color: r.status === 'ignored' ? colors.textTertiary : colors.textPrimary }}>
                  {r.amount && <b style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{r.amount} </b>}
                  {r.name}{r.prep && <span style={{ color: colors.textTertiary }}>, {r.prep}</span>}
                </span>
                {n && <span style={{ fontSize: 13, color: n.color }}>{n.text}</span>}
                {r.unscaled && <span style={{ fontSize: 13, color: colors.textTertiary }}>Not scaled, adjust by taste</span>}
              </div>
              {r.status !== 'unknown' && (
                <span style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', color: r.status === 'buy' ? colors.textSecondary : c.fg }}>{(({"buy": "To buy", "check": "Check", "have": "Have", "ignored": "Skipped"}) as Record<string, string>)[String(r.status)] ?? ''}</span>
              )}
            </li>
          );
        })}
      </ul>

      {counts.buy > 0 && (
        <div style={{ borderTop: `1px solid ${colors.border}`, padding: '14px 0 12px' }}>
          <button type="button" onClick={onAddToList} disabled={adding}
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, borderRadius: 10, background: 'none', border: `1px solid ${colors.borderDark}`, color: colors.textPrimary, fontWeight: 600, fontSize: 14, cursor: adding ? 'wait' : 'pointer' }}>
            <ShoppingCart size={16} aria-hidden="true" /> {((counts.buy) === 1 ? `Add ${counts.buy} to shopping list` : `Add ${counts.buy} to shopping list`)}
          </button>
        </div>
      )}
    </section>
  );
}
