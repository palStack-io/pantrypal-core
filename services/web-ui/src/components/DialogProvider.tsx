import { createContext, useContext, useState, useCallback, useRef, type ReactNode } from 'react';
import { AlertTriangle, KeyRound, ShoppingCart, Trash2, UserX, type LucideIcon } from 'lucide-react';
import { Modal } from './Modal';
import { getColors } from '../colors';
import { useTheme } from '../context/ThemeContext';

// Design pass 2026-12-03: the confirm dialog drew a 40px emoji (a warning sign by default). Callers still pass the
// emoji they always did (the token sweep will move them to names); this maps each to a line icon from the house set.
// '' means no icon. Anything unknown falls back to the warning icon rather than showing an emoji.
const ICONS: Record<string, LucideIcon> = { '⚠️': AlertTriangle, '🗑️': Trash2, '👤': UserX, '🔑': KeyRound, '🛒': ShoppingCart };

interface ConfirmOptions {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmVariant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
  icon?: string;
}

interface DialogState {
  message: string;
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmVariant: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
  icon: string;
}

interface DialogContextValue {
  confirm: (message: string, opts?: ConfirmOptions) => Promise<boolean>;
}

const DialogContext = createContext<DialogContextValue | null>(null);

export function DialogProvider({ children }: { children: ReactNode }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const resolveRef = useRef<((v: boolean) => void) | null>(null);

  const confirm = useCallback((message: string, {
    title, confirmLabel,
    cancelLabel, confirmVariant = 'danger', icon = '⚠️',
  }: ConfirmOptions = {}): Promise<boolean> => {
    return new Promise((resolve) => {
      resolveRef.current = resolve;
      setDialog({ message, title, confirmLabel, cancelLabel, confirmVariant, icon });
    });
  }, []);

  const handleConfirm = () => { setDialog(null); resolveRef.current?.(true); };
  const handleCancel = () => { setDialog(null); resolveRef.current?.(false); };

  const Icon = dialog?.icon ? (ICONS[dialog.icon] ?? AlertTriangle) : null;
  const danger = (dialog?.confirmVariant || 'danger') === 'danger';
  const iconNode = Icon ? (
    <span aria-hidden="true" data-testid="confirm-icon" style={{ width: 48, height: 48, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
      background: danger ? colors.expiredBg : colors.accentBg, color: danger ? colors.danger : colors.primaryDark }}>
      <Icon size={22} strokeWidth={2} />
    </span>
  ) : undefined;

  return (
    <DialogContext.Provider value={{ confirm }}>
      {children}
      <Modal
        isOpen={!!dialog} onClose={handleCancel}
        title={dialog?.title || "Confirm"} variant="confirm"
        icon={iconNode} confirmLabel={dialog?.confirmLabel || "Confirm"}
        confirmVariant={dialog?.confirmVariant || 'danger'}
        cancelLabel={dialog?.cancelLabel || "Cancel"} onConfirm={handleConfirm}
      >
        {dialog?.message}
      </Modal>
    </DialogContext.Provider>
  );
}

export const useDialog = () => useContext(DialogContext) as DialogContextValue;
export default DialogProvider;
