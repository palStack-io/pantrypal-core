import * as Dialog from '@radix-ui/react-dialog';
import { useRef, type CSSProperties, type ReactNode } from 'react';

/**
 * The one way pantryPal opens a dialog (2026-11-11).
 *
 * Built on Radix Dialog, which gives every dialog what the hand-written
 * `useModalBehavior` hook did not:
 *   - a real focus trap (Tab no longer walks out to the page behind),
 *   - layered dismissal: Escape closes only the TOP dialog. The old hook added
 *     one document keydown listener per dialog, so Escape on a ChoicePopover
 *     opened inside ScanReceiptModal also closed the receipt dialog and threw
 *     away the scanned items,
 *   - focus moved in on open and returned to the opener on close,
 *   - scroll lock, portal to <body>, and aria-modal / aria-labelledby wiring.
 *
 * Layout stays ours: the overlay is the flex container that centres the panel
 * (Radix's "scrollable overlay" pattern), and both take inline styles from the
 * theme tokens like every other pantryPal component. Put the visible heading
 * in <DialogTitle>; that is what screen readers announce.
 */
export function DialogLayer({
  open = true,
  onClose,
  overlayStyle,
  style,
  children,
  role,
  closeOnOutsideClick = true,
  testId,
}: {
  open?: boolean;
  onClose: () => void;
  overlayStyle: CSSProperties;
  style: CSSProperties;
  children: ReactNode;
  /** 'alertdialog' for a choice the user must answer. */
  role?: 'dialog' | 'alertdialog';
  closeOnOutsideClick?: boolean;
  testId?: string;
}) {
  // Radix returns focus to a Dialog.Trigger. Ours open from app state, so
  // remember whatever had focus when the dialog opened and go back to it.
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay style={overlayStyle}>
          <Dialog.Content
            {...(role ? { role } : {})}
            aria-describedby={undefined}
            data-testid={testId}
            style={style}
            onPointerDownOutside={(e) => { if (!closeOnOutsideClick) e.preventDefault(); }}
            onOpenAutoFocus={() => { opener.current = document.activeElement as HTMLElement | null; }}
            onCloseAutoFocus={(e) => {
              const back = opener.current;
              if (back && back.isConnected) { e.preventDefault(); back.focus(); }
            }}
          >
            {children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function DialogTitle({ children, style, as, translate, className }: { children: ReactNode; style?: CSSProperties; as?: 'h2' | 'h3' | 'span'; translate?: 'yes' | 'no'; className?: string }) {
  const Tag = as ?? 'h2';
  return (
    <Dialog.Title asChild>
      <Tag style={style} className={className} translate={translate}>{children}</Tag>
    </Dialog.Title>
  );
}

export default DialogLayer;
