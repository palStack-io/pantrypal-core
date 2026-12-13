import { X } from 'lucide-react';
import { DialogLayer, DialogTitle } from '../ui/DialogLayer';
import { getColors, spacing, borderRadius } from '../../colors';

type Colors = ReturnType<typeof getColors>;

// ── Shared modal shell ────────────────────────────────────────────────────────
export function ModalShell({ colors, onClose, title, subtitle, headerAccessory, maxWidth = '600px', children, footer }: {
  colors: Colors;
  onClose: () => void;
  title: string;
  subtitle?: string;
  /** Rendered next to the title — provenance chips and the like. */
  headerAccessory?: React.ReactNode;
  maxWidth?: string;
  children: React.ReactNode;
  /** Pinned below the scroll area, so Save stays reachable in a long editor. */
  footer?: React.ReactNode;
}) {
  return (
    <DialogLayer
      onClose={onClose}
      overlayStyle={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: spacing.xl }}
      style={{ background: colors.card, borderRadius: '16px', width: '100%', maxWidth, maxHeight: '90vh', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 64px rgba(0,0,0,0.3)' }}
    >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.md, padding: `${spacing.xl} ${spacing.xl}`, borderBottom: `1px solid ${colors.border}`, flexShrink: 0 }}>
          <div style={{ minWidth: 0 }}>
            <DialogTitle style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: colors.textPrimary }}>{title}</DialogTitle>
            {subtitle && <p style={{ margin: `${spacing.xs} 0 0`, fontSize: '13px', color: colors.textSecondary }}>{subtitle}</p>}
            {headerAccessory && <div style={{ marginTop: spacing.sm }}>{headerAccessory}</div>}
          </div>
          <button onClick={onClose} aria-label="Close" style={{ background: 'none', border: 'none', cursor: 'pointer', color: colors.textSecondary, padding: spacing.xs, display: 'flex', flexShrink: 0 }}><X size={20} /></button>
        </div>
        <div style={{ padding: spacing.xl, overflowY: 'auto', flex: 1 }}>{children}</div>
        {footer && (
          <div style={{ padding: `${spacing.md} ${spacing.xl}`, borderTop: `1px solid ${colors.border}`, flexShrink: 0, background: colors.card, borderRadius: '0 0 16px 16px' }}>
            {footer}
          </div>
        )}
    </DialogLayer>
  );
}

export const inputStyle = (colors: Colors): React.CSSProperties => ({
  width: '100%', padding: '10px 12px', background: colors.background, border: `1px solid ${colors.border}`,
  borderRadius: borderRadius.lg, fontSize: '14px', color: colors.textPrimary, fontFamily: 'inherit', boxSizing: 'border-box',
});

/**
 * Input variant for a field an extractor flagged as uncertain. A warning-toned
 * rail rather than a red error: nothing is wrong yet, it just wants a human
 * glance before it gets saved.
 */
export const inputUncertain = (colors: Colors): React.CSSProperties => ({
  ...inputStyle(colors),
  borderColor: colors.warning,
  borderLeft: `3px solid ${colors.warning}`,
  background: colors.warningBg,
});

export const btnPrimary = (colors: Colors, disabled = false): React.CSSProperties => ({
  padding: '10px 20px', borderRadius: borderRadius.lg, background: disabled ? colors.textTertiary : colors.primary,
  color: colors.onPrimary, fontWeight: 600, fontSize: '14px', cursor: disabled ? 'not-allowed' : 'pointer', border: 'none', fontFamily: 'inherit',
});

export const btnGhost = (colors: Colors): React.CSSProperties => ({
  padding: '10px 20px', borderRadius: borderRadius.lg, background: 'none', color: colors.textSecondary,
  fontWeight: 600, fontSize: '14px', cursor: 'pointer', border: `1px solid ${colors.border}`, fontFamily: 'inherit',
});

/** Dashed "add another row" affordance, used by ingredients and steps alike. */
export const btnAddRow = (colors: Colors): React.CSSProperties => ({
  background: 'none', border: `1px dashed ${colors.border}`, borderRadius: borderRadius.md, padding: spacing.sm,
  width: '100%', cursor: 'pointer', color: colors.primary, fontSize: '13px', fontWeight: 600, fontFamily: 'inherit',
});

export type ChipTone = 'accent' | 'success' | 'info' | 'warning' | 'neutral';

/**
 * Small status pill. Every tone resolves through the theme — the recipe modals
 * used to hardcode #f97316 / #22c55e / #a855f7, which meant they ignored dark
 * mode and drifted from the palette whenever it changed.
 */
export const chip = (colors: Colors, tone: ChipTone = 'accent'): React.CSSProperties => {
  const fg = {
    accent: colors.primary, success: colors.success, info: colors.info,
    warning: colors.warningText, neutral: colors.textSecondary,
  }[tone];
  return {
    fontSize: '12px', fontWeight: 600, padding: `3px ${spacing.sm}`, borderRadius: borderRadius.full,
    background: tone === 'warning' ? colors.warningBg : colors.accentBg, color: fg,
    display: 'inline-flex', alignItems: 'center', gap: spacing.xs, whiteSpace: 'nowrap',
  };
};

export const sectionTitle = (colors: Colors): React.CSSProperties => ({
  margin: `0 0 ${spacing.sm}`, fontSize: '13px', fontWeight: 700, color: colors.textPrimary,
});

export const fieldLabel = (colors: Colors): React.CSSProperties => ({
  display: 'block', marginBottom: spacing.xs, fontSize: '12px', fontWeight: 600, color: colors.textSecondary,
});

export const errorText = (colors: Colors): React.CSSProperties => ({
  color: colors.danger, fontSize: '13px', margin: `${spacing.sm} 0 0`,
});
