import Button from '../Button';
import { useTheme } from '../../context/ThemeContext';
import { getColors, borderRadius } from '../../colors';

interface Props {
  ideas: number;
  gaps: number;
  /** The review list is on screen, so the "waiting" bar is not needed. */
  reviewing: boolean;
  busy: boolean;
  onReview: () => void;
}

/**
 * Above the week strip: tell you ideas are waiting (with a way back to the list), and which slots none of your
 * recipes fits (Core has no AI to fill them: add one by hand or from a link). The ideas themselves, Keep all, Clear and the plan style live in the review list.
 */
export function PlanBanner({ ideas, gaps, reviewing, onReview }: Props) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const waiting = ideas > 0 && !reviewing;
  if (!waiting && gaps === 0) return null;
  return (
    <div role="region" aria-label="Ideas for your week" data-testid="plan-banner"
      style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', padding: '10px 14px', borderRadius: borderRadius.lg, background: colors.accentBg, border: `1px solid ${colors.border}`, color: colors.textPrimary }}>
      <div style={{ flex: '1 1 240px', fontSize: 14 }}>
        {waiting && <strong>{ideas === 1 ? `${ideas} idea waiting` : `${ideas} ideas waiting`}</strong>}
        {!waiting && ideas === 0 && <strong>No ideas fit your open slots</strong>}
        {gaps > 0 && <span style={{ color: colors.textSecondary }}>{waiting || ideas === 0 ? ' · ' : ''}{gaps === 1 ? `${gaps} slot has no good match` : `${gaps} slots have no good match`}. No recipe of yours fits; add one by hand or from a link.</span>}
      </div>
      {waiting && <Button size="sm" onClick={onReview}>Review</Button>}
    </div>
  );
}

export default PlanBanner;
