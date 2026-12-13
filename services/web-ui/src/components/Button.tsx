import { useState, type ReactNode, type CSSProperties } from 'react';
import { getColors, getGradient, borderRadius, spacing } from '../colors';
import { useTheme } from '../context/ThemeContext';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerOutline' | 'success';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps {
  children?: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  onClick?: () => void;
  disabled?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
  fullWidth?: boolean;
  style?: CSSProperties;
  type?: 'button' | 'submit' | 'reset';
  /** Required for an icon-only button (no children). */
  'aria-label'?: string;
  title?: string;
}

export default function Button({
  children, variant = 'primary', size = 'md', onClick,
  disabled = false, loading = false, icon, iconRight,
  fullWidth = false, style = {}, type = 'button', 'aria-label': ariaLabel, title,
}: ButtonProps) {
  const [pressed, setPressed] = useState(false);
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const gradient = getGradient(isDark);

  const sizeMap = {
    sm: { padding: '6px 14px', fontSize: '13px', height: '32px', iconSize: 14, gap: '5px', radius: borderRadius.md },
    md: { padding: '9px 20px', fontSize: '14px', height: '38px', iconSize: 16, gap: '6px', radius: borderRadius.lg },
    lg: { padding: '12px 28px', fontSize: '15px', height: '44px', iconSize: 18, gap: '8px', radius: borderRadius.xl },
  };

  const variantStyles = {
    primary:   { background: gradient.primary, color: colors.onPrimary, border: 'none', shadow: 'none', hoverShadow: '0 2px 6px rgba(0,0,0,0.18)' },
    // Neutral since 2026-11-29 (polish audit #13): amber-on-amber made every secondary button read as a second primary.
    secondary: { background: colors.card, color: colors.textPrimary, border: `1px solid ${colors.borderDark}`, shadow: 'none', hoverShadow: `0 2px 8px ${isDark ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.07)'}` },
    ghost:     { background: 'transparent', color: colors.textSecondary, border: `1.5px solid ${colors.border}`, shadow: 'none', hoverShadow: 'none' },
    danger:    { background: 'linear-gradient(135deg, #ff3b30 0%, #d00 100%)', color: '#fff', border: 'none', shadow: '0 2px 8px rgba(255,59,48,0.3)', hoverShadow: '0 4px 16px rgba(255,59,48,0.4)' },
    // A destructive action that is not the point of its card (Delete my account, design pass 2026-12-03): red words
    // and a red hairline, no fill, so it never outranks the page's one primary.
    dangerOutline: { background: 'transparent', color: colors.danger, border: `1px solid ${colors.danger}`, shadow: 'none', hoverShadow: 'none' },
    success:   { background: gradient.success, color: '#fff', border: 'none', shadow: 'none', hoverShadow: '0 2px 6px rgba(0,0,0,0.18)' },
  };

  const sz = sizeMap[size] || sizeMap.md;
  const vr = variantStyles[variant] || variantStyles.primary;
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      onClick={!isDisabled ? onClick : undefined}
      onMouseDown={() => setPressed(true)}
      onMouseUp={() => setPressed(false)}
      onMouseLeave={() => setPressed(false)}
      disabled={isDisabled}
      aria-label={ariaLabel}
      title={title}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        gap: sz.gap, padding: children == null ? 0 : sz.padding, minWidth: children == null ? sz.height : undefined, height: sz.height, fontSize: sz.fontSize,
        fontWeight: '600', letterSpacing: '-0.1px', borderRadius: sz.radius,
        background: vr.background, color: vr.color, border: vr.border,
        boxShadow: pressed ? 'none' : vr.shadow,
        cursor: isDisabled ? 'not-allowed' : 'pointer',
        opacity: isDisabled ? 0.55 : 1, transition: 'color 0.15s var(--ease-out), background-color 0.15s var(--ease-out), border-color 0.15s var(--ease-out), box-shadow 0.15s var(--ease-out), opacity 0.15s var(--ease-out), transform 0.15s var(--ease-out)',
        transform: pressed ? 'scale(0.97)' : 'scale(1)',
        width: fullWidth ? '100%' : undefined,
        outline: 'none', whiteSpace: 'nowrap', userSelect: 'none',
        ...style,
      }}
    >
      {loading ? (
        <LoadingDot color={vr.color} />
      ) : (
        <>
          {icon && <span style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>{icon}</span>}
          {children}
          {iconRight && <span style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>{iconRight}</span>}
        </>
      )}
    </button>
  );
}

function LoadingDot({ color }: { color: string }) {
  return (
    <span style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
      {[0, 1, 2].map(i => (
        <span key={i} style={{ width: 5, height: 5, borderRadius: '50%', backgroundColor: color, animation: `btnDot 1.2s ease-in-out ${i * 0.2}s infinite`, opacity: 0.7 }} />
      ))}
    </span>
  );
}
