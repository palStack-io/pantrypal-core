import { useEffect, useState } from 'react';
import { getColors, spacing, borderRadius, typography } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { getDateEstimate } from '../../api';
import { formatDate } from '../../utils/dateUtils';
import type { DateEstimate } from '../../types';
import { productName, rangeText } from './dateEstimateText';

interface Props {
  name: string;
  category: string;
  location: string;
  /** The form's current date (ISO) and whether it came from this estimate. */
  value: string;
  fromEstimate: boolean;
  onUse: (estimate: DateEstimate) => void;
}

/**
 * Research wave 4 (PANTRYPAL_ROADMAP 5f, dates): USDA FoodKeeper's "about" date for what is being added.
 *
 * Only offered when the name clearly is a FoodKeeper product and the category agrees (the server decides; anything
 * unsure returns nothing and this renders nothing). Never filled in silently: the person taps "Use about <date>",
 * and the line keeps saying "about" and where it came from. When FoodKeeper says to go by the package, it says that.
 */
export function DateEstimateHint({ name, category, location, value, fromEstimate, onUse }: Props) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [est, setEst] = useState<DateEstimate | null>(null);

  useEffect(() => {
    if (name.trim().length < 2 || !category || !location) { setEst(null); return; }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      getDateEstimate(name.trim(), category, location, ctrl.signal).then(setEst).catch(() => setEst(null));
    }, 400);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [name, category, location]);

  if (!est) return null;
  const what = productName(est);
  const box = { marginTop: spacing.sm, padding: '10px 12px', borderRadius: borderRadius.md, background: colors.accentBg, fontSize: typography.size.sm, color: colors.textSecondary, lineHeight: 1.5 } as const;

  if (est.package) {
    return <div data-testid="date-estimate" style={box}>{`USDA FoodKeeper goes by the date on the package for ${what}. Check it and add it here.`}</div>;
  }
  if (!est.days || !est.expiry_date) return null;
  const range = rangeText(est.days);
  const place = (({"freezer": "in the freezer", "fridge": "in the fridge", "pantry": "in the pantry"}) as Record<string, string>)[String(est.place)] ?? '';
  if (fromEstimate && value === est.expiry_date) {
    return <div data-testid="date-estimate" style={box}>{`About ${formatDate(est.expiry_date)}, from USDA FoodKeeper (${what}: ${range} ${place}). Change it any time.`}</div>;
  }
  return (
    <div data-testid="date-estimate" style={{ ...box, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
      <span style={{ flex: '1 1 220px' }}>{`USDA FoodKeeper: ${what} keeps about ${range} ${place}.`}</span>
      <button type="button" onClick={() => onUse(est)}
        style={{ minHeight: '40px', padding: '0 14px', borderRadius: borderRadius.full, border: `1.5px solid ${colors.primary}`, background: colors.card, color: colors.primaryDark, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer' }}>
        {`Use about ${formatDate(est.expiry_date)}`}
      </button>
    </div>
  );
}

export default DateEstimateHint;
