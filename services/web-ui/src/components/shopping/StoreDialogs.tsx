import { useState, type CSSProperties, type ReactNode } from 'react';
import { ChevronUp, ChevronDown, X } from 'lucide-react';
import { DialogLayer, DialogTitle } from '../ui/DialogLayer';
import { getColors } from '../../colors';
import type { ShoppingItem, ShopStore } from '../../types';
import { moveAisle } from './aisleGroups';

type Colors = ReturnType<typeof getColors>;

/** The aisle's name as people read it. */
export function useAisleName() {
  return (key: string) => (({"alcohol": "Beer, wine and spirits", "bakery": "Bakery", "baking": "Baking and spices", "breakfast": "Breakfast, coffee and tea", "dairy": "Dairy and eggs", "deli": "Deli", "drinks": "Drinks", "frozen": "Frozen", "household": "Household and cleaning", "meat": "Meat and seafood", "other": "Everything else", "pantry": "Pasta, rice and cans", "personal": "Health, beauty and baby", "pet": "Pets", "produce": "Fruit and vegetables", "snacks": "Snacks"}) as Record<string, string>)[String(key)] ?? '';
}

function Shell({ colors, title, onClose, children, footer }: { colors: Colors; title: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  return (
    <DialogLayer
      onClose={onClose}
      overlayStyle={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      style={{ background: colors.background, borderRadius: 20, width: '100%', maxWidth: 520, maxHeight: 'calc(100dvh - 32px)', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 64px rgba(0,0,0,0.3)', outline: 'none' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '20px 20px 8px' }}>
        <DialogTitle style={{ margin: 0, flex: 1, fontSize: 22, fontWeight: 700, color: colors.textPrimary }}>{title}</DialogTitle>
        <button type="button" onClick={onClose} aria-label="Close"
          style={{ width: 40, height: 40, borderRadius: 20, border: 0, background: colors.cardHover, color: colors.textSecondary, display: 'grid', placeItems: 'center', cursor: 'pointer' }}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div style={{ padding: '8px 20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 18 }}>{children}</div>
      <div style={{ display: 'flex', gap: 12, padding: '16px 20px 20px' }}>{footer}</div>
    </DialogLayer>
  );
}

const chipStyle = (colors: Colors, on: boolean): CSSProperties => ({
  display: 'inline-flex', alignItems: 'center', minHeight: 40, padding: '0 16px', borderRadius: 999, cursor: 'pointer', fontSize: 15, fontWeight: 500,
  border: `1px solid ${on ? colors.textPrimary : colors.border}`, background: on ? colors.textPrimary : colors.card, color: on ? colors.background : colors.textPrimary,
  transition: 'background-color 150ms var(--ease-out), color 150ms var(--ease-out)',
});

const buttons = (colors: Colors) => ({
  secondary: { flex: '0 0 auto', minWidth: 110, minHeight: 48, padding: '0 18px', borderRadius: 12, border: `1px solid ${colors.border}`, background: colors.card, color: colors.textPrimary, fontSize: 16, fontWeight: 600, cursor: 'pointer' } as CSSProperties, // i18n-ignore: CSS value
  primary: { flex: 1, minHeight: 48, padding: '0 18px', borderRadius: 12, border: 0, background: colors.primary, color: colors.onPrimary, fontSize: 16, fontWeight: 600, cursor: 'pointer' } as CSSProperties,
});

const label: CSSProperties = { fontSize: 13, fontWeight: 600, margin: '0 0 8px' };

/** Where an item is bought: a store (or any store) and an aisle. Both are remembered for the next time. */
export function MoveItemDialog({ item, stores, order, colors, onClose, onSave }: {
  item: ShoppingItem; stores: ShopStore[]; order: string[]; colors: Colors; onClose: () => void;
  onSave: (changes: { store_id: number | null; aisle: string | null }) => Promise<void>;
}) {
  const name = useAisleName();
  const [store, setStore] = useState<number | null>(item.store_id ?? null);
  const [aisle, setAisle] = useState<string>(item.aisle || 'other');
  const [saving, setSaving] = useState(false);
  const b = buttons(colors);
  const storeOrder = stores.find(s => s.id === store)?.aisle_order ?? order;
  const save = async () => {
    setSaving(true);
    try { await onSave({ store_id: store, aisle }); onClose(); } catch { setSaving(false); }
  };
  return (
    <Shell colors={colors} title={`Where to get ${item.name}`} onClose={onClose}
      footer={<><button type="button" style={b.secondary} onClick={onClose}>Cancel</button>
        <button type="button" style={b.primary} onClick={save} disabled={saving}>Save</button></>}>
      <section>
        <h3 style={{ ...label, color: colors.textSecondary }}>Store</h3>
        <div role="group" aria-label="Store" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {stores.map(s => (
            <button key={s.id} type="button" aria-pressed={store === s.id} onClick={() => setStore(s.id)} style={chipStyle(colors, store === s.id)}><span translate="no">{s.name}</span></button>
          ))}
          <button type="button" aria-pressed={store === null} onClick={() => setStore(null)} style={chipStyle(colors, store === null)}>Any store</button>
        </div>
      </section>
      <section>
        <h3 style={{ ...label, color: colors.textSecondary }}>Aisle</h3>
        <div role="group" aria-label="Aisle" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {storeOrder.map(k => (
            <button key={k} type="button" aria-pressed={aisle === k} onClick={() => setAisle(k)} style={chipStyle(colors, aisle === k)}>{name(k)}</button>
          ))}
        </div>
      </section>
      <p style={{ margin: 0, fontSize: 14, color: colors.textSecondary }}>We'll remember this the next time it goes on the list.</p>
    </Shell>
  );
}

/** Add a store by name. */
export function AddStoreDialog({ colors, onClose, onSave }: { colors: Colors; onClose: () => void; onSave: (name: string) => Promise<void> }) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const b = buttons(colors);
  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!value.trim()) return;
    setSaving(true);
    try { await onSave(value.trim()); onClose(); } catch { setSaving(false); }
  };
  return (
    <Shell colors={colors} title="Add a store" onClose={onClose}
      footer={<><button type="button" style={b.secondary} onClick={onClose}>Cancel</button>
        <button type="submit" form="pp-add-store" style={b.primary} disabled={saving || !value.trim()}>Add store</button></>}>
      <form id="pp-add-store" onSubmit={save}>
        <label htmlFor="pp-store-name" style={{ ...label, display: 'block', color: colors.textSecondary }}>Store name</label>
        <input id="pp-store-name" autoFocus value={value} maxLength={60} onChange={e => setValue(e.target.value)} placeholder="Trader Joe's, the farmers market"
          style={{ width: '100%', boxSizing: 'border-box', height: 48, borderRadius: 12, border: `1px solid ${colors.borderDark}`, background: colors.card, color: colors.textPrimary, padding: '0 14px', fontSize: 16 }} />
        <p style={{ margin: '10px 0 0', fontSize: 14, color: colors.textSecondary }}>Your list sorts itself into aisles. Set this store's aisle order once and every trip follows it.</p>
      </form>
    </Shell>
  );
}

/** A store's name and aisle order, and removing it. */
export function StoreSettingsDialog({ store, colors, onClose, onSave, onDelete }: {
  store: ShopStore; colors: Colors; onClose: () => void;
  onSave: (changes: { name: string; aisle_order: string[] }) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const name = useAisleName();
  const [title, setTitle] = useState(store.name);
  const [order, setOrder] = useState(store.aisle_order);
  const [saving, setSaving] = useState(false);
  const b = buttons(colors);
  const save = async () => {
    if (!title.trim()) return;
    setSaving(true);
    try { await onSave({ name: title.trim(), aisle_order: order }); onClose(); } catch { setSaving(false); }
  };
  const arrow: CSSProperties = { width: 40, height: 40, borderRadius: 10, border: `1px solid ${colors.border}`, background: colors.card, color: colors.textPrimary, display: 'grid', placeItems: 'center', cursor: 'pointer' };
  return (
    <Shell colors={colors} title="This store" onClose={onClose}
      footer={<><button type="button" style={b.secondary} onClick={onClose}>Cancel</button>
        <button type="button" style={b.primary} onClick={save} disabled={saving || !title.trim()}>Save</button></>}>
      <div>
        <label htmlFor="pp-store-rename" style={{ ...label, display: 'block', color: colors.textSecondary }}>Store name</label>
        <input id="pp-store-rename" value={title} maxLength={60} onChange={e => setTitle(e.target.value)}
          style={{ width: '100%', boxSizing: 'border-box', height: 48, borderRadius: 12, border: `1px solid ${colors.borderDark}`, background: colors.card, color: colors.textPrimary, padding: '0 14px', fontSize: 16 }} />
      </div>
      <section>
        <h3 style={{ ...label, color: colors.textSecondary }}>Aisle order</h3>
        <p style={{ margin: '0 0 10px', fontSize: 14, color: colors.textSecondary }}>Put the aisles in the order you walk them. Your list follows it here.</p>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 14 }}>
          {order.map((k, i) => (
            <li key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px 6px 14px', borderTop: i ? `1px solid ${colors.border}` : 0 }}>
              <span style={{ width: 24, fontSize: 13, color: colors.textTertiary, fontVariantNumeric: 'tabular-nums' }}>{i + 1}</span>
              <span style={{ flex: 1, fontSize: 16, color: colors.textPrimary }}>{name(k)}</span>
              <button type="button" style={{ ...arrow, opacity: i === 0 ? 0.35 : 1 }} disabled={i === 0} aria-label={`Move ${name(k)} up`} onClick={() => setOrder(o => moveAisle(o, k, -1))}><ChevronUp size={18} aria-hidden="true" /></button>
              <button type="button" style={{ ...arrow, opacity: i === order.length - 1 ? 0.35 : 1 }} disabled={i === order.length - 1} aria-label={`Move ${name(k)} down`} onClick={() => setOrder(o => moveAisle(o, k, 1))}><ChevronDown size={18} aria-hidden="true" /></button>
            </li>
          ))}
        </ol>
      </section>
      <button type="button" onClick={async () => { await onDelete(); }} style={{ alignSelf: 'flex-start', minHeight: 44, padding: '0 4px', border: 0, background: 'none', color: colors.expiredText, fontSize: 15, fontWeight: 600, cursor: 'pointer' }}>
        Remove this store
      </button>
    </Shell>
  );
}
