import { getColors, borderRadius, typography } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import type { DateKind } from '../../types';

const KINDS: DateKind[] = ['best_before', 'use_by'];

/**
 * What the printed words say: "Best before" or "Use by" (research wave 4, 5f). Optional; tapping the chosen one again
 * clears it. A use-by item is never offered "Still good" in the check-in.
 */
export function DateKindPicker({ value, onChange }: { value: DateKind | null; onChange: (k: DateKind | null) => void }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const chip = (on: boolean) => ({
    minHeight: '40px', padding: '0 14px', borderRadius: borderRadius.full, fontFamily: 'inherit', cursor: 'pointer',
    fontSize: typography.size.sm, fontWeight: typography.weight.medium,
    border: `1.5px solid ${on ? colors.primary : colors.border}`, background: on ? colors.primary : colors.card,
    color: on ? colors.onPrimary : colors.textPrimary,
  } as const);
  return (
    <div role="group" aria-label="The package says" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '10px' }}>
      <span style={{ fontSize: typography.size.sm, color: colors.textSecondary, marginRight: '4px' }}>The package says</span>
      {KINDS.map(k => (
        <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(value === k ? null : k)} style={chip(value === k)}>
          {(({"best_before": "Best before", "use_by": "Use by"}) as Record<string, string>)[String(k)] ?? ''}
        </button>
      ))}
    </div>
  );
}

export default DateKindPicker;
