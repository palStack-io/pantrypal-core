import { ComponentType, ReactNode } from 'react';
import { getColors, spacing, borderRadius } from '../../colors';
import { useTheme } from '../../context/ThemeContext';

/**
 * On/off toggle switch.
 *
 * `label` is REQUIRED, not optional. axe reported these as "buttons with no
 * discernible text" on Settings -> Notifications (four of them) and Settings ->
 * Security: a screen reader announced "switch, on" with no indication of what
 * was on. The visible text sits in a sibling element with no programmatic
 * relationship to the control, so the name has to be passed in.
 */
export function Toggle({ checked, onChange, disabled, label }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  return (
    // A 44px tap area around the 42x24 track (polish wave 2, S2: the track itself was the whole target).
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      style={{
        width: '50px', height: '44px', border: 'none', padding: 0, background: 'none',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        cursor: disabled ? 'not-allowed' : 'pointer', flexShrink: 0, opacity: disabled ? 0.5 : 1,
      }}
    >
      <span aria-hidden="true" style={{
        width: '42px', height: '24px', borderRadius: '12px', position: 'relative', display: 'block',
        background: checked ? colors.primary : (isDark ? '#44403c' : '#d6d3d1'),
        transition: 'background 0.15s var(--ease-out)',
      }}>
        <span style={{
          position: 'absolute', top: '3px', left: checked ? '21px' : '3px',
          width: '18px', height: '18px', borderRadius: '50%', background: '#fff',
          transition: 'left 0.15s var(--ease-out)', boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
        }} />
      </span>
    </button>
  );
}

/**
 * A titled card that groups related settings.
 *
 * The `icon` gradient square is the pattern another settings page already used and no
 * other settings surface had, so the tabs all read flatter than the one tab
 * that had been given attention. Optional, so a section with no sensible glyph
 * simply omits it rather than reaching for a vague one.
 */
export function SettingsSection({ icon: Icon, title, description, children, action }: { icon?: ComponentType<{ size?: number; color?: string }>; title: string; description?: string; children?: ReactNode; action?: ReactNode }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  return (
    <section style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg, marginBottom: spacing.lg, overflow: 'hidden' }}>
      <header style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.lg, padding: `${spacing.lg} ${spacing.xl}`, borderBottom: children != null ? `1px solid ${colors.border}` : 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: spacing.md, minWidth: 0 }}>
          {Icon && (
            <div aria-hidden="true" style={{
              width: '36px', height: '36px', flex: '0 0 36px', borderRadius: borderRadius.md,
              // Flat tint, not a gradient tile (design standard: no decorative gradients; design pass 2026-12-03).
              background: colors.accentBg,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <Icon size={18} color={colors.primaryDark} />
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: colors.textPrimary }}>{title}</h2>
            {description && <p style={{ margin: '4px 0 0', fontSize: '13px', color: colors.textSecondary, lineHeight: 1.5 }}>{description}</p>}
          </div>
        </div>
        {action && <div style={{ flexShrink: 0 }}>{action}</div>}
      </header>
      {children != null && <div style={{ padding: spacing.xl }}>{children}</div>}
    </section>
  );
}

/** A single setting row: label + helper text on the left, control on the right. */
export function SettingRow({ label, description, children, last }: { label: string; description?: string; children: ReactNode; last?: boolean }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: spacing.lg, padding: `${spacing.md} 0`, borderBottom: last ? 'none' : `1px solid ${colors.border}` }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: '600', fontSize: '14px', color: colors.textPrimary }}>{label}</div>
        {description && <div style={{ fontSize: '12px', color: colors.textSecondary, marginTop: '2px', lineHeight: 1.4 }}>{description}</div>}
      </div>
      <div style={{ flexShrink: 0 }}>{children}</div>
    </div>
  );
}

/** Shared field styles for inputs/selects/labels/buttons inside settings. */
export function useSettingsStyles() {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const input = {
    width: '100%', padding: '10px 12px', borderRadius: borderRadius.md,
    border: `1px solid ${colors.border}`, background: colors.background,
    color: colors.textPrimary, fontSize: '14px', boxSizing: 'border-box' as const,
    fontFamily: 'inherit' as const,
  };
  return {
    colors,
    input,
    select: {
      ...input,
      appearance: 'none' as const, WebkitAppearance: 'none' as const,
      backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23888' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
      backgroundRepeat: 'no-repeat', backgroundPosition: 'right 10px center', paddingRight: '28px',
    },
    label: { display: 'block', fontWeight: '600', fontSize: '13px', color: colors.textPrimary, marginBottom: '6px' },
    help: { fontSize: '12px', color: colors.textSecondary, marginTop: '4px', lineHeight: 1.4 },
    primaryBtn: {
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
      padding: '10px 18px', borderRadius: borderRadius.md, border: 'none',
      background: colors.primary, color: colors.onPrimary, fontSize: '14px', fontWeight: '600', minHeight: '44px', cursor: 'pointer',
    },
    secondaryBtn: {
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
      padding: '10px 18px', borderRadius: borderRadius.md, border: `1px solid ${colors.border}`,
      background: 'transparent', color: colors.textPrimary, fontSize: '14px', fontWeight: '600', cursor: 'pointer',
    },
  };
}
