import { useState } from 'react';
import { Plus, Minus } from 'lucide-react';
import { getColors } from '../../colors';
import * as format from '../../utils/format';

interface Props {
  colors: ReturnType<typeof getColors>;
  /** Resolves when saved; throws to put the typed text back. */
  onAdd: (name: string, quantity: number) => Promise<void>;
  onEmpty: () => void;
}

const MAX_QTY = 99;

/** One bar to add an item: the name, a − n + stepper, and Add (the one filled button in this area). */
export function AddItemBar({ colors, onAdd, onEmpty }: Props) {
  const [name, setName] = useState('');
  const [qty, setQty] = useState(1);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) { onEmpty(); return; }
    const n = qty;
    // Clear at once so quick entries do not run together while the request is in flight.
    setName(''); setQty(1);
    try { await onAdd(clean, n); } catch { setName(clean); setQty(n); }
  };

  const step = { width: 36, height: 38, background: 'none', border: 0, color: colors.textSecondary, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' } as const;
  return (
    <form onSubmit={submit} style={{ display: 'flex', alignItems: 'center', gap: 8, background: colors.card, border: `1px solid ${colors.borderDark}`, borderRadius: 14, padding: '6px 6px 6px 14px' }}>
      <Plus size={18} aria-hidden="true" color={colors.textTertiary} style={{ flexShrink: 0 }} />
      <input aria-label="New item" value={name} onChange={e => setName(e.target.value)} placeholder="Add an item"
        style={{ flex: 1, minWidth: 0, height: 44, background: 'none', border: 0, outline: 'none', color: colors.textPrimary, fontSize: 16 }} />
      <span role="group" aria-label="How many" style={{ display: 'flex', alignItems: 'center', border: `1px solid ${colors.border}`, borderRadius: 10, height: 40, flexShrink: 0 }}>
        <button type="button" aria-label="Fewer" disabled={qty <= 1} onClick={() => setQty(q => Math.max(1, q - 1))} style={{ ...step, opacity: qty <= 1 ? 0.4 : 1 }}><Minus size={16} aria-hidden="true" /></button>
        <output aria-live="polite" style={{ minWidth: 20, textAlign: 'center', fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: colors.textPrimary }}>{format.number(qty)}</output>
        <button type="button" aria-label="More" disabled={qty >= MAX_QTY} onClick={() => setQty(q => Math.min(MAX_QTY, q + 1))} style={step}><Plus size={16} aria-hidden="true" /></button>
      </span>
      <button type="submit" style={{ flexShrink: 0, height: 44, padding: '0 16px', borderRadius: 10, border: 0, cursor: 'pointer', background: colors.primary, color: colors.onPrimary, fontSize: 16, fontWeight: 600 }}>
        Add
      </button>
    </form>
  );
}
