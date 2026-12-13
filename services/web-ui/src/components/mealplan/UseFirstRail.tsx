import { useTheme } from '../../context/ThemeContext';
import { getColors, getFreshness, borderRadius } from '../../colors';
import { getDaysUntilExpiry, getFreshnessState } from '../../utils/dateUtils';
import { DRAG_TYPE, encodeDrag } from '../../utils/mealplan';

export interface RailItem { id: string | number; name: string; expiry_date?: string | null }
/** community: a library recipe (id is its community id), forked into the pantry's recipes only when it is placed. */
export interface RailIdea { id: string; name: string; servings: number | null; community?: boolean }

interface Props {
  items: RailItem[];
  ideas: RailIdea[];
  onPickIdea: (idea: RailIdea) => void;
  /** The ideas are for what a receipt just added, not for what is best used soon. */
  justBought?: boolean;
}

/**
 * What is best used soon, and recipes that use it. Each item's day count wears the app's freshness colour
 * (no side stripe: 2026-11-29, same as the inventory card); ideas drag onto a day, or tap to choose a day and a meal. Wins first: no counts of anything lost.
 */
export function UseFirstRail({ items, ideas, onPickIdea, justBought = false }: Props) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const fresh = getFreshness(isDark);
  return (
    <aside aria-label="Use first" data-testid="use-first-rail"
      style={{ padding: 12, borderRadius: borderRadius.xl, background: colors.card, border: `1px solid ${colors.border}`, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2 style={{ margin: 0, fontSize: 15, color: colors.textPrimary }}>Use first</h2>
      {items.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13, color: colors.textSecondary }}>Nothing is close to its date right now.</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
          {items.map((i, idx) => {
            const days = getDaysUntilExpiry(i.expiry_date);
            const tone = fresh[getFreshnessState(i.expiry_date)];
            return (
              // A plain list with dividers, not a box per row inside the panel (design pass 2026-12-03).
              <li key={i.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 2px', borderTop: idx === 0 ? 'none' : `1px solid ${colors.border}`, fontSize: 13, color: colors.textPrimary }}>
                <span translate="no">{i.name}</span>
                <span style={{ color: tone.fg, fontWeight: 600, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                  {days === null ? '' : days < 0 ? "date passed" : days === 0 ? "today" : ((days) === 1 ? `in ${days} day` : `in ${days} days`)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {ideas.length > 0 && (
        <>
          <h3 style={{ margin: 0, fontSize: 13, color: colors.textSecondary }}>{justBought ? "Ideas for what you just bought" : "Ideas for these"}</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {ideas.map((r) => (
              <button
                key={r.id}
                type="button"
                // a library recipe has no recipe id until it is placed, so it is tapped, not dragged
                draggable={!r.community}
                onDragStart={(ev) => { ev.dataTransfer.setData(DRAG_TYPE, encodeDrag({ kind: 'recipe', recipe_id: r.id, title: r.name, servings: r.servings })); ev.dataTransfer.effectAllowed = 'copy'; }}
                onClick={() => onPickIdea(r)}
                aria-label={`Add ${r.name} to a day`}
                style={{ border: 'none', minHeight: 32, cursor: r.community ? 'pointer' : 'grab', padding: '4px 10px', borderRadius: borderRadius.md, background: 'transparent', boxShadow: `inset 0 0 0 1px ${colors.borderDark}`, color: colors.textPrimary, font: 'inherit', fontSize: 13, fontWeight: 600, textAlign: 'left' }}
              >{r.name}</button>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}

export default UseFirstRail;
