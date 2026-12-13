import { Bell, Check } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { getColors, borderRadius } from '../../colors';
import CookedMark from '../CookedMark';
import { DRAG_TYPE, encodeDrag } from '../../utils/mealplan';
import type { MealPlanEntry } from '../../mealplanApi';
import MealMenu, { type MealMenuItem } from './MealMenu';

interface Props {
  entry: MealPlanEntry;
  arrived: boolean;
  justCooked: boolean;
  /** Leftovers are already planned for this meal. */
  hasLeftovers: boolean;
  /** Dinner is drawn larger than the other meals. */
  large?: boolean;
  onCook: (e: MealPlanEntry) => void;
  onMove: (e: MealPlanEntry) => void;
  onRemove: (e: MealPlanEntry) => void;
  onLeftovers?: (e: MealPlanEntry) => void;
  onReminder?: (e: MealPlanEntry) => void;
}

/**
 * One meal in the open day. A planned meal has ONE primary button (Mark cooked) and a menu for the rest; a cooked
 * meal is a quiet line. Draggable to a day on the strip, and every drag has a menu equivalent ("Move to…").
 */
export function MealRow({ entry, arrived, justCooked, hasLeftovers, large, onCook, onMove, onRemove, onLeftovers, onReminder }: Props) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const cooked = !!entry.cooked_at;
  const title = entry.title;

  const items: MealMenuItem[] = [
    { key: 'move', label: "Move to…", ariaLabel: `Move ${title} to another day or meal`, onSelect: () => onMove(entry) },
  ];
  if (onLeftovers && !entry.leftover_of && !hasLeftovers) {
    items.push({ key: 'leftovers', label: "Plan leftovers", ariaLabel: `Plan leftovers of ${title}`, onSelect: () => onLeftovers(entry) });
  }
  if (onReminder && !cooked) {
    items.push({ key: 'reminder', label: "Reminder", ariaLabel: `Set a reminder for ${title}`, onSelect: () => onReminder(entry) });
  }
  items.push({ key: 'remove', label: "Remove", ariaLabel: `Remove ${title}`, onSelect: () => onRemove(entry) });

  const menu = <MealMenu label={`More actions for ${title}`} items={items} />;
  const dragProps = {
    draggable: true,
    onDragStart: (ev: React.DragEvent) => { ev.dataTransfer.setData(DRAG_TYPE, encodeDrag({ kind: 'entry', id: entry.id })); ev.dataTransfer.effectAllowed = 'move'; },
  };

  if (cooked) {
    return (
      <div {...dragProps} data-testid="meal-card" className={arrived ? 'pp-slide-in' : undefined}
        style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 4px', color: colors.textSecondary, cursor: 'grab' }}>
        <CookedMark size={14} celebrate={justCooked} />
        <span style={{ flex: 1, minWidth: 0, fontSize: 13, overflowWrap: 'break-word' }}>{title}</span>
        <span style={{ fontSize: 12 }}>Cooked</span>
        {menu}
      </div>
    );
  }

  return (
    <div {...dragProps} data-testid="meal-card" className={arrived ? 'pp-slide-in' : undefined}
      // Wraps (polish pass 1, 2026-11-29): at 390px the title got whatever the buttons left and broke one letter per line
      // ("So / up / an / d"). The title keeps at least 160px; past that the buttons drop below it.
      style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 8, padding: large ? 12 : '6px 10px', borderRadius: borderRadius.md, background: colors.cardHover, border: `1px solid ${colors.border}`, color: colors.textPrimary, cursor: 'grab' }}>
      <div style={{ flex: '1 1 160px', minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: large ? 16 : 13, lineHeight: 1.3, overflowWrap: 'break-word' }}>{title}</div>
        <div style={{ fontSize: 12, color: colors.textSecondary }}>
          {/* A leftovers title already says "Leftovers: ..." (design pass 2026-12-03: the line under it repeated it). */}
          {entry.leftover_of && entry.title.startsWith("Leftovers") ? null : entry.leftover_of ? "Leftovers" : entry.servings ? ((entry.servings) === 1 ? `${entry.servings} serving` : `${entry.servings} servings`) : null}
        </div>
        {(entry.cue || entry.remind_time) && (
          <div data-testid="cue-line" style={{ fontSize: 12, color: colors.textSecondary, display: 'flex', alignItems: 'center', gap: 4, overflowWrap: 'break-word' }}>
            {entry.remind_time && <Bell size={11} aria-hidden="true" />}
            <span>{[entry.cue, entry.remind_time && `remind ${entry.remind_time}`].filter(Boolean).join(' · ')}</span>
          </div>
        )}
      </div>
      <button type="button" onClick={() => onCook(entry)} aria-label={`Mark ${title} as cooked`} title="Mark cooked"
        style={{ minHeight: 32, padding: '0 10px', display: 'inline-flex', alignItems: 'center', gap: 4, border: `1.5px solid ${colors.borderDark}`, background: 'transparent', color: colors.textPrimary, borderRadius: borderRadius.md, cursor: 'pointer', font: 'inherit', fontSize: 12, fontWeight: 700 }}>
        <Check size={14} aria-hidden="true" />Mark cooked
      </button>
      {menu}
    </div>
  );
}

export default MealRow;
