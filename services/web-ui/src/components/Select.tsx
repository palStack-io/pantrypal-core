import { type ReactNode, type SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { getColors, spacing, borderRadius, typography } from '../colors';
import { useTheme } from '../context/ThemeContext';

/**
 * The app's select control.
 *
 * *** This is a STYLED NATIVE `<select>`, deliberately — not a custom listbox. ***
 *
 * The complaint it fixes is OS chrome: 22 bare `<select>` elements rendered the
 * platform's own control (grey bevel, system arrow, system font) against an
 * otherwise styled app, and on Windows/Linux they looked nothing like the rest
 * of pantryPal. `appearance: none` plus our own chevron removes all of that.
 *
 * What it deliberately does NOT do is replace the popup list. A custom listbox
 * needs a portal, focus trap, full ARIA and keyboard model, and it would be a
 * downgrade for two real cases here: `CookingTab`'s timezone list is hundreds of
 * entries where native type-ahead matters, and on mobile the native wheel beats
 * anything we would hand-roll. So the closed control is ours and the open list
 * stays the platform's.
 *
 * API is `value` / `onChange` / `disabled` / children, identical to the native
 * element it replaces, so every call site is a one-line swap.
 */
interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'style' | 'children' | 'size'> {
  children: ReactNode;
  /** Merged over the base style, for width or grid placement. */
  style?: React.CSSProperties;
  /** Shrinks padding and font for dense rows. Named `density` because the
   *  native select already has a numeric `size` attribute. */
  density?: 'md' | 'sm';
  invalid?: boolean;
}

export function Select({ children, style, density = 'md', invalid, disabled, ...rest }: SelectProps) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const dense = density === 'sm';

  // The chevron is absolutely positioned over the control, so the select needs
  // right padding to keep long option text from running underneath it.
  return (
    <div style={{ position: 'relative', display: 'block', ...style }}>
      <select
        {...rest}
        disabled={disabled}
        style={{
          appearance: 'none',
          WebkitAppearance: 'none',
          MozAppearance: 'none',
          width: '100%',
          padding: dense
            ? `7px 30px 7px ${spacing.sm}`
            : `10px 34px 10px ${spacing.md}`,
          fontFamily: 'inherit',
          fontSize: dense ? typography.size.sm : '14px',
          lineHeight: 1.3,
          color: colors.textPrimary,
          background: disabled ? colors.background : colors.card,
          border: `1.5px solid ${invalid ? colors.danger : colors.border}`,
          borderRadius: borderRadius.md,
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.6 : 1,
          // Firefox draws a focus ring inside the control; :focus-visible in
          // App.css handles it consistently instead.
          outline: 'none',
        }}
      >
        {children}
      </select>
      <ChevronDown
        size={dense ? 14 : 16}
        aria-hidden="true"
        style={{
          position: 'absolute',
          right: dense ? '9px' : '12px',
          top: '50%',
          transform: 'translateY(-50%)',
          pointerEvents: 'none',
          color: disabled ? colors.textTertiary : colors.textSecondary,
        }}
      />
    </div>
  );
}

export default Select;
