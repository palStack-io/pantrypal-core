import { type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { getColors, spacing, typography } from '../colors';
import { useTheme } from '../context/ThemeContext';

/**
 * The app's checkbox.
 *
 * Six bare `<input type="checkbox">` elements rendered the platform control,
 * which on every major browser is **system blue** — the only non-amber
 * interactive colour in pantryPal, and most visible on Import / Export where it
 * sat alone in a cream panel.
 *
 * The real input stays in the tree (visually hidden, not `display: none`) so it
 * keeps its native focus, keyboard and label semantics; the visible box is a
 * sibling driven by the input's state. `accent-color` alone would recolour the
 * tick but leaves the platform's box shape and size, so it isn't enough.
 */
interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Main label. Omit for a bare box in a table cell. */
  label?: ReactNode;
  /** Helper line under the label. */
  description?: ReactNode;
  disabled?: boolean;
  /** Accessible name when there is no visible label. */
  ariaLabel?: string;
}

export function Checkbox({ checked, onChange, label, description, disabled, ariaLabel }: CheckboxProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);

  return (
    <label
      style={{
        display: 'inline-flex',
        alignItems: description ? 'flex-start' : 'center',
        gap: spacing.sm,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.checked)}
        // Visually hidden but still focusable and still the accessibility
        // source of truth — `display: none` would take it out of the tab order.
        style={{
          position: 'absolute',
          opacity: 0,
          width: '18px',
          height: '18px',
          margin: 0,
          cursor: disabled ? 'not-allowed' : 'pointer',
        }}
      />
      <span
        aria-hidden="true"
        style={{
          width: '18px',
          height: '18px',
          flex: '0 0 18px',
          marginTop: description ? '2px' : 0,
          // NOT borderRadius.sm — 8px on an 18px box reads as a radio button.
          borderRadius: '5px',
          border: `1.5px solid ${checked ? colors.primary : colors.borderDark}`,
          background: checked ? colors.primary : colors.card,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'background 0.12s var(--ease-out), border-color 0.12s var(--ease-out)',
        }}
      >
        {checked && <Check size={13} color="#fff" strokeWidth={3} />}
      </span>
      {(label || description) && (
        <span style={{ minWidth: 0 }}>
          {label && (
            <span style={{ display: 'block', fontSize: '14px', fontWeight: typography.weight.medium, color: colors.textPrimary }}>
              {label}
            </span>
          )}
          {description && (
            <span style={{ display: 'block', fontSize: typography.size.sm, color: colors.textSecondary, marginTop: '1px', lineHeight: 1.45 }}>
              {description}
            </span>
          )}
        </span>
      )}
    </label>
  );
}

export default Checkbox;
