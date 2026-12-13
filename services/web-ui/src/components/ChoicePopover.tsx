import { useRef } from 'react';
import * as AlertDialog from '@radix-ui/react-alert-dialog';
import { getColors, spacing, borderRadius } from '../colors';

interface ChoicePopoverOption {
  label: string;
  onSelect: () => void;
}

interface ChoicePopoverProps {
  colors: ReturnType<typeof getColors>;
  title: string;
  subtitle?: string;
  options: ChoicePopoverOption[];
  onDismiss: () => void;
}

/**
 * A short question with a few answers, shown over whatever is open.
 *
 * Radix AlertDialog (2026-11-11): focus moves to the first answer, Tab stays
 * inside, and Escape answers THIS prompt only. Before, it had no role and no
 * key handling of its own, so Escape fell through to the dialog underneath
 * (ScanReceiptModal closed and dropped the scanned items instead of adding
 * them). Escape and a click on the dim both mean "dismiss", the same answer.
 */
export default function ChoicePopover({ colors, title, subtitle, options, onDismiss }: ChoicePopoverProps) {
  const opener = useRef<HTMLElement | null>(null);
  return (
    <AlertDialog.Root open onOpenChange={(open) => { if (!open) onDismiss(); }}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay
          onClick={onDismiss}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1100,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: spacing.lg,
          }}
        >
          <AlertDialog.Content
            onClick={e => e.stopPropagation()}
            onOpenAutoFocus={() => { opener.current = document.activeElement as HTMLElement | null; }}
            onCloseAutoFocus={(e) => {
              const back = opener.current;
              if (back && back.isConnected) { e.preventDefault(); back.focus(); }
            }}
            {...(subtitle ? {} : { 'aria-describedby': undefined })}
            style={{
              background: colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.xl,
              boxShadow: '0 16px 48px rgba(0,0,0,0.25)', width: '100%', maxWidth: '360px', overflow: 'hidden',
            }}
          >
            <div style={{ padding: `${spacing.lg} ${spacing.lg} ${spacing.md}` }}>
              <AlertDialog.Title style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: colors.textPrimary }}>{title}</AlertDialog.Title>
              {subtitle && (
                <AlertDialog.Description style={{ margin: `${spacing.sm} 0 0`, fontSize: '13px', color: colors.textSecondary, lineHeight: 1.5 }}>
                  {subtitle}
                </AlertDialog.Description>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', borderTop: `1px solid ${colors.border}` }}>
              {options.map((opt, i) => (
                <button
                  key={i}
                  onClick={opt.onSelect}
                  style={{
                    width: '100%', padding: `${spacing.md} ${spacing.lg}`, background: 'none', border: 'none',
                    borderTop: i > 0 ? `1px solid ${colors.border}` : 'none', cursor: 'pointer', fontSize: '14px',
                    fontWeight: '500', color: colors.primary, textAlign: 'left', fontFamily: 'inherit',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </AlertDialog.Content>
        </AlertDialog.Overlay>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
