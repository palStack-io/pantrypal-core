import { useEffect, useState } from 'react';
import { getColors, spacing, borderRadius, typography } from '../../colors';
import { useTheme } from '../../context/ThemeContext';
import { getLastPrice, addTypedPrice } from '../../api';
import * as format from '../../utils/format';
import { formatDate } from '../../utils/dateUtils';
import type { LastPrice as Price } from '../../types';

/**
 * What this pantry last paid for the item (research wave 4, PANTRYPAL_ROADMAP 5f part B): from a receipt line or
 * typed here. Says where it came from and when; prices stay optional and are never shared with other pantries.
 */
export function LastPrice({ itemId }: { itemId: number | string }) {
  const { isDark, highContrast } = useTheme();
  const colors = getColors(isDark, highContrast);
  const [price, setPrice] = useState<Price | null>(null);
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState('');
  const [store, setStore] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getLastPrice({ item_id: itemId }).then((p) => { if (live) setPrice(p); }).catch(() => {});
    return () => { live = false; };
  }, [itemId]);

  const save = async () => {
    const v = parseFloat(value);
    if (!Number.isFinite(v) || v <= 0) return;
    setBusy(true);
    setError(null);
    try {
      await addTypedPrice(itemId, Math.round(v * 100), store.trim() || null);
      setPrice(await getLastPrice({ item_id: itemId }));
      setAdding(false); setValue(''); setStore('');
    } catch {
      setError("That price didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const input = { padding: '8px 10px', borderRadius: borderRadius.md, border: `1.5px solid ${colors.border}`, background: colors.card, color: colors.textPrimary, fontFamily: 'inherit', fontSize: '14px' } as const;
  const link = { background: 'none', border: 'none', padding: '6px 0', minHeight: '36px', cursor: 'pointer', color: colors.primaryDark, fontWeight: 600, fontFamily: 'inherit', fontSize: '14px' } as const;
  const amount = price ? format.money(price.unit_price_cents / 100, price.currency) : '';
  return (
    <div data-testid="last-price" style={{ marginTop: spacing.md, fontSize: typography.size.sm, color: colors.textSecondary }}>
      {error && <p role="alert" style={{ margin: `0 0 ${spacing.xs}`, color: colors.danger }}>{error}</p>}
      {price
        ? <span>{price.store
            ? `Last paid ${amount} at ${price.store}, ${formatDate(price.bought_on)}`
            : `Last paid ${amount} on ${formatDate(price.bought_on)}`}
            {price.source === 'typed' ? ` · ${"typed"}` : ''}</span>
        : <span>No price yet.</span>}
      {!adding
        ? <div><button type="button" onClick={() => setAdding(true)} style={link}>Add what you paid</button></div>
        : (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginTop: '6px' }}>
            <input aria-label="Amount paid" type="number" step="0.01" min="0" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} style={{ ...input, width: '100px' }} />
            <input aria-label="Store" placeholder="Store (optional)" value={store} onChange={(e) => setStore(e.target.value)} style={{ ...input, width: '150px' }} />
            <button type="button" disabled={busy || !value} onClick={save} style={{ ...link, opacity: value ? 1 : 0.5 }}>Save price</button>
          </div>
        )}
    </div>
  );
}

export default LastPrice;
