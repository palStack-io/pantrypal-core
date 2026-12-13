import { Leaf, Snowflake } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { QuickTip } from '../../api';
import type { Item } from '../../types';
import { getColors } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { useDateAction } from '../items/useDateAction';
import { daysText, tipText } from './tipText';
import './tips.css';

/**
 * The Expiring soon line (2026-12-08, board 2 of the tips mock-ups, adapted to the real card grid): the quickest way to
 * save this item. Freezing when it adds time (the same button and rules as the item page, so the time said is the date
 * a tap sets), "doesn't freeze well" when FoodKeeper says so, otherwise the first tip for this food.
 */
export default function CardTip({ item, tip, onChanged }: { item: Item; tip: QuickTip; onChanged: () => void }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const { busy, run } = useDateAction(item, onChanged);
  const vars = {
    '--pp-tip-ink': tip.kind === 'no_freeze' ? colors.textSecondary : colors.success,
    '--pp-tip-text': colors.textPrimary,
    '--pp-tip-border': colors.borderDark,
    '--pp-tip-hover': colors.cardHover,
  } as CSSProperties;

  const line = tip.kind === 'freeze' ? `Freezing keeps it about ${daysText(tip.days)} more.`
    : tip.kind === 'no_freeze' ? "Doesn't freeze well, best used soon."
    : tipText(tip.tip).title + '.';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', ...vars }} data-testid="card-tip">
      <p className="pp-card-tip"><Leaf size={14} aria-hidden="true" /><span>{line}</span></p>
      {tip.kind === 'freeze' && (
        <button type="button" className="pp-card-tip-act" disabled={busy}
          onClick={(e) => { e.stopPropagation(); run('frozen'); }}>
          <Snowflake size={14} aria-hidden="true" /> Moved to the freezer
        </button>
      )}
    </div>
  );
}
