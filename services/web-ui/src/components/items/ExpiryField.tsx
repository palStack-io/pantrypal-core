import * as format from '../../utils/format';
import { useState } from 'react';
import { getColors, spacing, borderRadius, typography } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { getDaysUntilExpiry, getFreshnessState, formatDate } from '../../utils/dateUtils';
import { getFreshness } from '../../colors';

/**
 * Expiry, set by how long you've got rather than by picking a calendar date.
 *
 * The form asked for an `<input type="date">`, whose visible mask is the
 * browser's locale format — `mm/dd/yyyy` regardless of where the user is — and
 * which makes you do the arithmetic. In practice nobody knows a tin's date; they
 * know "about six months". The presets do the arithmetic, the date input stays
 * for when someone is reading a printed date off a packet, and the echo line
 * shows the resulting date in a readable form plus the day count the rest of the
 * app now leads with.
 */
const PRESETS: { key: string; label: string; days: number }[] = [
  { key: "expiry.preset.week1", label: "1 week", days: 7 },
  { key: "expiry.preset.weeks2", label: "2 weeks", days: 14 },
  { key: "expiry.preset.month1", label: "1 month", days: 30 },
  { key: "expiry.preset.months6", label: "6 months", days: 182 },
  { key: "expiry.preset.year1", label: "1 year", days: 365 },
];

/** Local-midnight ISO date `days` from today. Avoids the UTC drift parseLocalDate exists for. */
function isoInDays(days: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

interface ExpiryFieldProps {
  value: string;
  onChange: (iso: string) => void;
  invalid?: boolean;
  error?: string;
}

export function ExpiryField({ value, onChange, invalid, error }: ExpiryFieldProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const fresh = getFreshness(isDark);
  const [showPicker, setShowPicker] = useState(false);

  const days = getDaysUntilExpiry(value);
  const tone = fresh[getFreshnessState(value)];

  // A preset is "active" when it lands on the same date it would set now.
  const activePreset = PRESETS.find(p => isoInDays(p.days) === value)?.key;

  const chip = (selected: boolean) => ({
    padding: '7px 11px',
    borderRadius: borderRadius.full,
    fontSize: typography.size.sm,
    fontWeight: typography.weight.medium,
    fontFamily: 'inherit',
    cursor: 'pointer',
    border: `1.5px solid ${selected ? colors.primary : colors.border}`,
    background: selected ? colors.primary : colors.card,
    color: selected ? colors.onPrimary : colors.textPrimary,
  } as const);

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
        {PRESETS.map(p => (
          <button
            key={p.key}
            type="button"
            onClick={() => { onChange(isoInDays(p.days)); setShowPicker(false); }}
            style={chip(activePreset === p.key)}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setShowPicker(v => !v)}
          style={{ ...chip(showPicker || (!!value && !activePreset)), borderStyle: 'dashed' }}
        >
          Pick a date
        </button>
        {value && (
          <button
            type="button"
            onClick={() => { onChange(''); setShowPicker(false); }}
            style={{ ...chip(false), border: 'none', background: 'transparent', color: colors.textSecondary }}
          >
            Clear
          </button>
        )}
      </div>

      {(showPicker || (!!value && !activePreset)) && (
        <input
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Expiry date"
          style={{
            marginTop: spacing.sm,
            padding: '9px 12px',
            borderRadius: borderRadius.md,
            border: `1.5px solid ${invalid ? colors.danger : colors.border}`,
            background: colors.card,
            color: colors.textPrimary,
            fontFamily: 'inherit',
            fontSize: '14px',
          }}
        />
      )}

      {/* Echo the result in words. A raw ISO or locale-masked field tells you
          nothing about whether you just set something sensible. */}
      {value && days !== null && (
        <div style={{ marginTop: spacing.sm, fontSize: typography.size.sm, color: colors.textSecondary }}>
          {"Expires"} <strong style={{ color: colors.textPrimary }}>{formatDate(value)}</strong>
          {' · '}
          <span style={{ color: tone.fg, fontWeight: typography.weight.semibold }}>
            {format.relativeDays(days)}
          </span>
        </div>
      )}
      {!value && (
        <div style={{ marginTop: spacing.sm, fontSize: typography.size.sm, color: colors.textTertiary }}>
          No expiry date — this item won't appear in expiry alerts.
        </div>
      )}
      {error && <p style={{ color: colors.danger, fontSize: '12px', marginTop: '4px' }}>{error}</p>}
    </div>
  );
}

export default ExpiryField;
