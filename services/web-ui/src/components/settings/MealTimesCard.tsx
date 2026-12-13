import { useEffect, useState } from 'react';
import { getColors, spacing, borderRadius } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../Toast';
import Button from '../Button';
import { getMealTimes, MEAL_SLOTS, setMealTimes, type MealTimes } from '../../mealplanApi';
import { apiErrorMessage } from '../../utils/apiError';

/**
 * When breakfast, lunch, dinner and snack happen in this household, used for the calendar download. Anyone in the
 * household can change it.
 */
export function MealTimesCard() {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const toast = useToast();
  const [times, setTimes] = useState<MealTimes | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let off = false;
    getMealTimes().then((tm) => { if (!off) setTimes(tm); }).catch(() => { if (!off) setTimes(null); });
    return () => { off = true; };
  }, []);

  if (!times) return null;

  const save = async () => {
    setSaving(true);
    try {
      setTimes(await setMealTimes(times));
      toast.success("Meal times saved.");
    } catch (err) {
      toast.error(apiErrorMessage(err, "We couldn't save those times. Try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="meal-times-title" style={{ marginTop: spacing.lg, padding: spacing.lg, borderRadius: borderRadius.xl, background: colors.card, border: `1px solid ${colors.border}`, display: 'flex', flexDirection: 'column', gap: spacing.md }}>
      <div>
        <h3 id="meal-times-title" style={{ margin: 0, fontSize: 18, color: colors.textPrimary }}>Meal times</h3>
        <p style={{ margin: '4px 0 0', fontSize: 14, color: colors.textSecondary }}>When breakfast, lunch, dinner and a snack happen in your household. It sets the times in your calendar download.</p>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing.md }}>
        {MEAL_SLOTS.map((slot) => (
          <label key={slot} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, color: colors.textSecondary }}>
            {(({"breakfast": "Breakfast", "dinner": "Dinner", "lunch": "Lunch", "snack": "Snack"}) as Record<string, string>)[String(slot)] ?? ''}
            <input
              type="time"
              value={times[slot]}
              onChange={(e) => setTimes({ ...times, [slot]: e.target.value })}
              style={{ minHeight: 44, padding: '0 10px', borderRadius: borderRadius.md, border: `1.5px solid ${colors.borderDark}`, background: colors.card, color: colors.textPrimary, font: 'inherit' }}
            />
          </label>
        ))}
      </div>
      <div><Button disabled={saving} onClick={() => void save()}>Save times</Button></div>
    </section>
  );
}

export default MealTimesCard;
