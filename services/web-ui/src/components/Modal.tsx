import { type ReactNode } from 'react';
import { X } from 'lucide-react';
import { getColors, borderRadius, spacing } from '../colors';
import Button from './Button';
import { useTheme } from '../context/ThemeContext';
import { DialogLayer, DialogTitle } from './ui/DialogLayer';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
  width?: string;
  variant?: 'default' | 'confirm';
  icon?: ReactNode;
  confirmLabel?: string;
  confirmVariant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
  cancelLabel?: string;
  onConfirm?: () => void;
  loading?: boolean;
}

export function Modal({
  isOpen, onClose, title, children, width = '500px',
  variant = 'default', icon, confirmLabel,
  confirmVariant = 'primary', cancelLabel, onConfirm, loading = false,
}: ModalProps) {
  const { isDark, highContrast, reduceTransparency } = useTheme();
  const colors = getColors(isDark, highContrast);
  // Escape (top dialog only), the focus trap, focus return, scroll lock and
  // labelling come from Radix Dialog through DialogLayer. It stays mounted and
  // takes `open`, so Radix runs its own close (focus goes back to the opener).

  const borderColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';

  return (
    <DialogLayer
      open={isOpen}
      onClose={onClose}
      role={variant === 'confirm' ? 'alertdialog' : undefined}
      overlayStyle={{ position: 'fixed', inset: 0, backgroundColor: reduceTransparency ? 'rgba(0,0,0,0.78)' : isDark ? 'rgba(0,0,0,0.65)' : 'rgba(0,0,0,0.45)', backdropFilter: reduceTransparency ? 'none' : 'blur(4px)', WebkitBackdropFilter: reduceTransparency ? 'none' : 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: spacing.lg, animation: 'modalBdIn 0.2s var(--ease-out)' }}
      style={{ backgroundColor: colors.card, borderRadius: '16px', border: `1px solid ${borderColor}`, boxShadow: isDark ? '0 24px 64px rgba(0,0,0,0.7)' : '0 16px 48px rgba(0,0,0,0.15)', width: '100%', maxWidth: width, maxHeight: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', animation: 'modalIn 0.24s var(--ease-out)' }}
    >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: `${spacing.lg} ${spacing.xl}`, borderBottom: `1px solid ${borderColor}`, flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {/* A confirm shows its icon once, in the body. */}
              {icon && variant !== 'confirm' && <span style={{ fontSize: '20px' }}>{icon}</span>}
              <DialogTitle style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: colors.textPrimary, letterSpacing: '-0.2px' }}>{title}</DialogTitle>
            </div>
            <button onClick={onClose} aria-label="Close dialog" style={{ background: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)', border: 'none', borderRadius: '8px', cursor: 'pointer', padding: '6px', display: 'flex', alignItems: 'center', color: colors.textSecondary, transition: 'background 0.15s var(--ease-out)' }}>
              <X size={16} strokeWidth={2.5} />
            </button>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: spacing.xl }}>
            {variant === 'confirm' && icon ? (
              <div style={{ textAlign: 'center', paddingBottom: spacing.lg }}>
                <div style={{ fontSize: '40px', marginBottom: spacing.md, display: 'flex', justifyContent: 'center' }}>{icon}</div>
                <p style={{ margin: 0, fontSize: '14px', color: colors.textSecondary, lineHeight: 1.6 }}>{children}</p>
              </div>
            ) : children}
          </div>
          {variant === 'confirm' && (
            <div style={{ display: 'flex', gap: spacing.md, justifyContent: 'flex-end', padding: `${spacing.md} ${spacing.xl} ${spacing.lg}`, borderTop: `1px solid ${borderColor}`, flexShrink: 0 }}>
              <Button variant="ghost" size="md" onClick={onClose}>{cancelLabel ?? "Cancel"}</Button>
              <Button variant={confirmVariant} size="md" loading={loading} onClick={onConfirm}>{confirmLabel ?? "Confirm"}</Button>
            </div>
          )}
    </DialogLayer>
  );
}

export default Modal;
