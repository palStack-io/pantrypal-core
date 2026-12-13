import { Check, Signpost, X } from 'lucide-react';
import { getColors } from '../../colors';
import { Pop } from '../../vendor/palstack-motion-kit';
import * as format from '../../utils/format';
import type { ShoppingItem } from '../../types';

interface Props {
  item: ShoppingItem;
  colors: ReturnType<typeof getColors>;
  onToggle: () => void;
  onRemove: () => void;
  /** Change where it is bought (store and aisle). Not offered in the basket. */
  onMove?: () => void;
}

/** One line of the list: tick, name (brand), how many, where to buy it, and a quiet remove. The aisle is the group
 * heading above the row (store aisles, 2026-12-08), so the row no longer repeats it. */
export function ShoppingRow({ item, colors, onToggle, onRemove, onMove }: Props) {
  const on = item.checked;
  return (
    <li className="pp-sl-row pp-row-in" style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 56, borderTop: `1px solid ${colors.border}` }}>
      <button type="button" onClick={onToggle} aria-pressed={on} aria-label={on ? `Take ${item.name} out of the basket` : `Put ${item.name} in the basket`}
        style={{ width: 44, height: 44, flexShrink: 0, background: 'none', border: 0, padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ width: 22, height: 22, borderRadius: 6, boxSizing: 'border-box', border: `2px solid ${on ? colors.success : colors.borderDark}`, background: on ? colors.success : 'transparent',
          display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'background-color 150ms var(--ease-out), border-color 150ms var(--ease-out)' }}>
          <Pop replay={on ? 'on' : 'off'} style={{ display: 'flex' }}>{on && <Check size={14} strokeWidth={3} color={colors.onPrimary} aria-hidden="true" />}</Pop>
        </span>
      </button>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, padding: '8px 0' }}>
        <span className={on ? 'pp-strike on' : 'pp-strike'} style={{ fontSize: 16, fontWeight: 500, color: on ? colors.textTertiary : colors.textPrimary, alignSelf: 'flex-start' }}>
          <span translate="no">{item.name}</span>{item.brand && <span translate="no" style={{ color: colors.textTertiary, fontWeight: 400 }}> · {item.brand}</span>}
        </span>
      </div>
      {(item.quantity ?? 1) > 1 && (
        <span style={{ fontSize: 13, fontWeight: 600, color: colors.textSecondary, background: colors.background, borderRadius: 999, padding: '2px 8px', fontVariantNumeric: 'tabular-nums' }}>
          {((item.quantity) === 1 ? `×${format.number(item.quantity ?? 1)}` : `×${format.number(item.quantity ?? 1)}`)}
        </span>
      )}
      {onMove && (
        <button type="button" className="pp-sl-row-remove" onClick={onMove} aria-label={`Where to get ${item.name}`} title={`Where to get ${item.name}`}
          style={{ width: 44, height: 44, flexShrink: 0, borderRadius: 10, background: 'none', border: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: colors.textTertiary }}>
          <Signpost size={18} aria-hidden="true" />
        </button>
      )}
      <button type="button" className="pp-sl-row-remove" onClick={onRemove} aria-label={`Remove ${item.name}`} title={`Remove ${item.name}`}
        style={{ width: 44, height: 44, flexShrink: 0, borderRadius: 10, background: 'none', border: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: colors.textTertiary }}>
        <X size={18} aria-hidden="true" />
      </button>
    </li>
  );
}
