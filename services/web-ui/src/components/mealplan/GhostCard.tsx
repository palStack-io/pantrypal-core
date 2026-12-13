import { Check, Repeat, X } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { getColors, borderRadius } from '../../colors';
import { ghostCurrent, type Ghost } from '../../utils/mealplan';

interface Props {
  ghost: Ghost;
  busy: boolean;
  onKeep: (key: string) => void;
  onSwap: (key: string) => void;
  onDismiss: (key: string) => void;
}

/**
 * A suggestion on the board: dashed and faded, NOT saved. Keep saves it, Swap shows the next-best idea for
 * this slot (no request), the cross dismisses it. It carries its reason in plain words ("uses spinach").
 */
export function GhostCard({ ghost, busy, onKeep, onSwap, onDismiss }: Props) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const c = ghostCurrent(ghost);
  const uses = c.reasons.map((r) => r.item).join(', ');
  const btn = {
    minHeight: 28, padding: '0 8px', border: `1px solid ${colors.border}`, background: colors.card, color: colors.textPrimary,
    cursor: 'pointer', borderRadius: borderRadius.sm, display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600,
  } as const;
  return (
    <div
      data-testid="ghost-card"
      style={{ padding: '6px 8px', borderRadius: borderRadius.md, border: `1.5px dashed ${colors.primary}`, background: colors.accentBg, color: colors.textPrimary, opacity: 0.92 }}
    >
      <div style={{ fontWeight: 600, fontSize: 13, lineHeight: 1.3, wordBreak: 'break-word' }}>{c.title}</div>
      <div style={{ fontSize: 12, color: colors.textSecondary }}>
        {uses ? `uses ${uses}` : "an idea for this slot"}

      </div>
      <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
        <button type="button" style={btn} disabled={busy} onClick={() => onKeep(ghost.key)} aria-label={`Keep ${c.title}`}>
          <Check size={13} aria-hidden="true" />Keep
        </button>
        {ghost.candidates.length > 1 && (
          <button type="button" style={btn} disabled={busy} onClick={() => onSwap(ghost.key)} aria-label={`Swap ${c.title} for another idea`}>
            <Repeat size={13} aria-hidden="true" />Swap
          </button>
        )}
        <button type="button" style={{ ...btn, minWidth: 28, padding: 0, justifyContent: 'center' }} disabled={busy} onClick={() => onDismiss(ghost.key)} aria-label={`Dismiss ${c.title}`}>
          <X size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export default GhostCard;
