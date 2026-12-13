import { useDocumentTitle } from '../utils/useDocumentTitle';
import { useEffect, useState } from 'react';
import { Package, PackageCheck, ShoppingBasket, MapPin, Plus, Settings2, ChevronDown, CloudOff, RefreshCw } from 'lucide-react';
import { getColors } from '../colors';
import { useShoppingItems } from '../hooks/useShoppingItems';
import LoadingSpinner from '../components/LoadingSpinner';
import { useToast } from '../components/Toast';
import { useDialog } from '../components/DialogProvider';
import { useTheme } from '../context/ThemeContext';
import { FillRing, Count } from '../vendor/palstack-motion-kit';
import EmptyState from '../components/EmptyState';
import * as format from '../utils/format';
import { AddItemBar } from '../components/shopping/AddItemBar';
import { ShoppingRow } from '../components/shopping/ShoppingRow';
import { useShopStores } from '../hooks/useShopStores';
import { ANY, layout, countFor } from '../components/shopping/aisleGroups';
import { MoveItemDialog, AddStoreDialog, StoreSettingsDialog, useAisleName } from '../components/shopping/StoreDialogs';
import { apiErrorMessage } from '../utils/apiError';
import type { ShoppingItem } from '../types';
import '../components/shopping/shopping.css';

const STORE_ERRORS = new Set(['store_exists', 'too_many_stores', 'name_required']);

// The basket's own button hides on a phone, where the bottom bar carries it.
const BASKET_PUT_CLASS = 'pp-sl-basket-put';

/**
 * The shopping list (redesign 2026-12-03, the pick: option A "To get + basket" on the design canvas
 * "pantryPal shopping list: mockups"). What is left to get on the left; ticked items move to the basket card, whose one
 * job is putting them in the pantry. On a phone the basket follows the list and its button sits in a bar at the bottom.
 */
export function ShoppingListPage() {
  const { isDark, highContrast } = useTheme();
  useDocumentTitle("Shopping list");
  const colors = getColors(isDark, highContrast);
  const toast = useToast();
  const dialog = useDialog();
  const { items, loading, offline, pending, dropped, ackDropped, addItem, updateItem, deleteItem, toggleChecked, clearChecked, importCheckedToInventory, suggestLowStock } = useShoppingItems();
  const shops = useShopStores();
  const aisleName = useAisleName();
  const [putting, setPutting] = useState(false);
  const [moving, setMoving] = useState<ShoppingItem | null>(null);
  const [addingStore, setAddingStore] = useState(false);
  const [editingStore, setEditingStore] = useState(false);
  const [openElsewhere, setOpenElsewhere] = useState<Set<number>>(new Set());

  // A change the server refused when the queue went out (an item someone else changed past saving, say): say so once.
  useEffect(() => {
    if (!dropped) return;
    toast.warning(((dropped) === 1 ? `${dropped} change couldn't be saved, so the list shows what's saved now.` : `${dropped} changes couldn't be saved, so the list shows what's saved now.`));
    ackDropped();
  }, [dropped]); // eslint-disable-line react-hooks/exhaustive-deps

  const toGet = items.filter(i => !i.checked);
  const basket = items.filter(i => i.checked);
  const total = items.length;

  const add = async (name: string, quantity: number) => {
    try {
      await addItem({ name, quantity, category: 'Uncategorized', ...(shops.pick !== ANY ? { store_id: shops.pick } : {}) }); // i18n-ignore: stored category sentinel
      toast.success("Added to your list");
    } catch (err) {
      toast.error("We couldn't add that item. Mind trying again?");
      throw err;
    }
  };

  const toggle = async (id: string | number) => {
    try { await toggleChecked(id); } catch { toast.error("That tick didn't save. Mind trying again?"); }
  };

  const remove = (id: string | number) => {
    const undo = deleteItem(id);
    toast.show({ message: "Removed from your list", type: 'info', duration: 5500, action: { label: "Undo", onClick: undo } });
  };

  const putInPantry = async () => {
    setPutting(true);
    try {
      const result = await importCheckedToInventory();
      toast.success(((result.added_count) === 1 ? `${result.added_count} item is in the pantry now` : `${result.added_count} items are in the pantry now`));
    } catch {
      toast.error("We couldn't put those in the pantry. Mind trying again?");
    } finally { setPutting(false); }
  };

  const clearBasket = async () => {
    const n = basket.length;
    if (!n) return;
    if (!await dialog.confirm("Everything in the basket comes off the list. Nothing goes into the pantry.", { title: "Clear the basket", confirmLabel: "Clear", icon: '' })) return;
    const undo = clearChecked();
    toast.show({ message: ((n) === 1 ? `Cleared ${n} item from the basket` : `Cleared ${n} items from the basket`), type: 'info', duration: 5500, action: { label: "Undo", onClick: undo } });
  };

  const runningLow = async () => {
    try {
      const result = await suggestLowStock();
      toast.success(((result.added_count) === 1 ? `Added ${result.added_count} item that's running low` : `Added ${result.added_count} items that are running low`));
    } catch {
      toast.error("We couldn't check what's running low. Mind trying again?");
    }
  };

  const move = async (item: ShoppingItem, changes: { store_id: number | null; aisle: string | null }) => {
    try { await updateItem(item.id, changes); toast.success(`${item.name} moved`); }
    catch (err) { toast.error(apiErrorMessage(err, "We couldn't move that. Mind trying again?")); throw err; }
  };

  // The server says why it refused a store (a name already taken, too many stores) as {code}: say that, in our words.
  const storeAction = async <T,>(run: () => Promise<T>) => {
    try { return await run(); }
    catch (err) {
      const code = (err as { response?: { data?: { detail?: { code?: string } } } })?.response?.data?.detail?.code;
      toast.error(code && STORE_ERRORS.has(code) ? (({"name_required": "Give the store a name.", "store_exists": "You already have a store with that name.", "too_many_stores": "That's as many stores as a pantry can keep. Remove one to add another."}) as Record<string, string>)[String(code)] ?? '' : "We couldn't save the store. Mind trying again?");
      throw err;
    }
  };

  const removeStore = async (id: number, name: string) => {
    if (!await dialog.confirm(`Items you get there stay on the list, for any store.`, { title: `Remove ${name}?`, confirmLabel: "Remove", icon: '' })) return;
    await storeAction(() => shops.remove(id));
    setEditingStore(false);
  };

  if (loading) return <LoadingSpinner />;

  const { groups, elsewhere } = layout(toGet, shops.stores, shops.aisles, shops.pick);
  const current = shops.pick === ANY ? undefined : shops.stores.find(s => s.id === shops.pick);
  const chip = (on: boolean): React.CSSProperties => ({ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 40, padding: '0 16px', borderRadius: 999, cursor: 'pointer', fontSize: 15, fontWeight: 500, whiteSpace: 'nowrap',
    border: `1px solid ${on ? colors.textPrimary : colors.border}`, background: on ? colors.textPrimary : colors.card, color: on ? colors.background : colors.textPrimary,
    transition: 'background-color 150ms var(--ease-out), color 150ms var(--ease-out)' });
  const chipCount = (on: boolean): React.CSSProperties => ({ fontSize: 13, fontVariantNumeric: 'tabular-nums', color: on ? colors.border : colors.textTertiary });
  const row = (item: ShoppingItem, canMove = true) => (
    <ShoppingRow key={item.client_id ?? item.id} item={item} colors={colors} onToggle={() => toggle(item.id)} onRemove={() => remove(item.id)} onMove={canMove ? () => setMoving(item) : undefined} />
  );
  const aisleHead = { display: 'flex', alignItems: 'baseline', gap: 8, margin: 0, padding: '16px 0 6px', fontSize: 13, fontWeight: 600, color: colors.textSecondary } as const;

  // The basket buttons act on what the server holds: wait until every waiting tick has reached it.
  const basketWaits = offline || pending > 0;
  const putLabel = ((basket.length) === 1 ? `Put ${basket.length} in the pantry` : `Put ${basket.length} in the pantry`);
  const putButton = (extra: React.CSSProperties = {}, className?: string) => (
    <button type="button" className={className} onClick={putInPantry} disabled={putting || basketWaits}
      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, padding: '0 18px', borderRadius: 12, border: 0, cursor: putting ? 'wait' : basketWaits ? 'not-allowed' : 'pointer', opacity: basketWaits ? 0.5 : 1,
        background: colors.primary, color: colors.onPrimary, fontSize: 16, fontWeight: 600, ...extra }}>
      <PackageCheck size={18} aria-hidden="true" /> {putLabel}
    </button>
  );
  const ghost = { display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 36, padding: '0 12px', borderRadius: 10, background: 'none', border: `1px solid ${colors.border}`, color: colors.textPrimary, fontSize: 13, fontWeight: 600, cursor: 'pointer' } as const;
  // Off while there is no signal: these need the server there and then (the status line above says so).
  const off = { opacity: 0.5, cursor: 'not-allowed' } as const;
  const heading = { margin: 0, fontSize: 18, fontWeight: 600, color: colors.textPrimary } as const;

  return (
    <div className="pp-sl">
      <header className="pp-sl-head">
        {total > 0 && (
          <div style={{ position: 'relative', width: 60, height: 60, flexShrink: 0 }}>
            <FillRing value={basket.length / total} size={60} stroke={6} track={colors.border} color={colors.primary} label={`${basket.length} of ${total} in the basket`} />
            <span aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700, color: colors.textPrimary, fontVariantNumeric: 'tabular-nums' }}>
              {format.number(basket.length)}/{format.number(total)}
            </span>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, color: colors.textPrimary }}>Shopping list</h1>
          <p style={{ margin: 0, fontSize: 16, color: colors.textSecondary }}>
            {total === 0 ? "Your list is empty" : (
              <>
                <Count value={toGet.length} format={n => ((Math.round(n)) === 1 ? `${format.number(Math.round(n))} to get` : `${format.number(Math.round(n))} to get`)} />
                {basket.length > 0 && <> · <Count value={basket.length} format={n => ((Math.round(n)) === 1 ? `${format.number(Math.round(n))} in the basket` : `${format.number(Math.round(n))} in the basket`)} /></>}
              </>
            )}
          </p>
        </div>
      </header>

      {(offline || pending > 0) && (
        <p role="status" className="pp-sl-sync" style={{ display: 'flex', alignItems: 'flex-start', gap: 10, margin: '-8px 0 16px', padding: '10px 14px', borderRadius: 12, background: colors.cardHover, color: colors.textSecondary, fontSize: 14 }}>
          {offline ? <CloudOff size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} /> : <RefreshCw size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />}
          <span>
            {offline ? "No signal. Changes save when you're back online; the pantry, basket and store buttons wait until then." : ((pending) === 1 ? `Saving ${format.number(pending)} change…` : `Saving ${format.number(pending)} changes…`)}
            {offline && pending > 0 && <> {((pending) === 1 ? `${format.number(pending)} change waiting.` : `${format.number(pending)} changes waiting.`)}</>}
          </span>
        </p>
      )}

      <div className="pp-sl-stores" role="group" aria-label="Shopping at">
        <span className="pp-sl-stores-label" style={{ fontSize: 14, color: colors.textSecondary }}>Shopping at</span>
        {shops.stores.map(s => {
          const on = shops.pick === s.id;
          return (
            <button key={s.id} type="button" aria-pressed={on} onClick={() => shops.setPick(s.id)} style={chip(on)}>
              {on && <MapPin size={16} aria-hidden="true" />}<span translate="no">{s.name}</span>
              <span style={chipCount(on)}>{format.number(countFor(toGet, shops.stores, s.id))}</span>
            </button>
          );
        })}
        <button type="button" aria-pressed={shops.pick === ANY} onClick={() => shops.setPick(ANY)} style={chip(shops.pick === ANY)}>
          {"Any store"}<span style={chipCount(shops.pick === ANY)}>{format.number(toGet.length)}</span>
        </button>
        <button type="button" onClick={() => setAddingStore(true)} disabled={offline} style={{ ...chip(false), borderStyle: 'dashed', color: colors.textSecondary, ...(offline ? off : {}) }}>
          <Plus size={16} aria-hidden="true" />Add a store
        </button>
        {current && (
          <button type="button" className="pp-sl-stores-edit" onClick={() => setEditingStore(true)} disabled={offline} style={{ ...ghost, ...(offline ? off : {}) }}>
            <Settings2 size={16} aria-hidden="true" />Aisle order
          </button>
        )}
      </div>

      <div className="pp-sl-body">
        <section aria-labelledby="pp-sl-toget" style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
          <AddItemBar colors={colors} onAdd={add} onEmpty={() => toast.warning("What should we call this item?")} />
          <div style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: 16, padding: '8px 16px 4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 0' }}>
              <h2 id="pp-sl-toget" style={heading}>{"To get"} <span style={{ color: colors.textTertiary, fontWeight: 400, fontVariantNumeric: 'tabular-nums' }}>{format.number(toGet.length)}</span></h2>
              <button type="button" onClick={runningLow} disabled={offline} style={{ ...ghost, ...(offline ? off : {}) }}>
                <Package size={16} aria-hidden="true" /><span className="pp-sl-long">Add what's running low</span><span className="pp-sl-short">Running low</span>
              </button>
            </div>
            {total === 0 ? (
              <EmptyState illustration="bag" title="Your shopping list is empty" body="Add something above, or pull in whatever is running low from the pantry." />
            ) : toGet.length === 0 ? (
              <p style={{ margin: 0, padding: '16px 0 20px', borderTop: `1px solid ${colors.border}`, fontSize: 14, color: colors.textSecondary }}>Everything on the list is in the basket.</p>
            ) : (
              <>
                {groups.map(g => (
                  <section key={g.aisle} aria-labelledby={`pp-sl-aisle-${g.aisle}`}>
                    <h3 id={`pp-sl-aisle-${g.aisle}`} style={aisleHead}>
                      {aisleName(g.aisle)}<span style={{ marginLeft: 'auto', fontWeight: 400, color: colors.textTertiary, fontVariantNumeric: 'tabular-nums' }}>{format.number(g.items.length)}</span>
                    </h3>
                    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{g.items.map(i => row(i))}</ul>
                  </section>
                ))}
                {elsewhere.map(e => {
                  const open = openElsewhere.has(e.store.id);
                  return (
                    <section key={e.store.id} style={{ borderTop: `1px solid ${colors.border}`, marginTop: 8 }}>
                      <button type="button" aria-expanded={open} onClick={() => setOpenElsewhere(prev => { const n = new Set(prev); if (n.has(e.store.id)) n.delete(e.store.id); else n.add(e.store.id); return n; })}
                        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, minHeight: 48, padding: 0, border: 0, background: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 600, color: colors.textSecondary, textAlign: 'left' }}>
                        <span style={{ flex: 1 }}>{((e.items.length) === 1 ? `${format.number(e.items.length)} for ${e.store.name}` : `${format.number(e.items.length)} for ${e.store.name}`)}</span>
                        <ChevronDown size={18} aria-hidden="true" style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 200ms var(--ease-out)' }} />
                      </button>
                      {open && <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{e.items.map(i => row(i))}</ul>}
                    </section>
                  );
                })}
              </>
            )}
          </div>
        </section>

        {basket.length > 0 && (
          <aside className="pp-sl-basket" aria-labelledby="pp-sl-basket-h" style={{ background: colors.card, border: `1px solid ${colors.borderDark}`, borderRadius: 16, padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ShoppingBasket size={20} aria-hidden="true" color={colors.success} />
              <h2 id="pp-sl-basket-h" style={{ ...heading, flex: 1 }}>{"In the basket"} <span style={{ color: colors.textTertiary, fontWeight: 400, fontVariantNumeric: 'tabular-nums' }}>{format.number(basket.length)}</span></h2>
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {basket.map(item => row(item, false))}
            </ul>
            {putButton({ marginTop: 8 }, BASKET_PUT_CLASS)}
            <button type="button" onClick={clearBasket} disabled={basketWaits} style={{ minHeight: 44, background: 'none', border: 0, color: colors.textSecondary, fontSize: 14, cursor: 'pointer', ...(basketWaits ? off : {}) }}>Clear the basket</button>
            <p style={{ margin: 0, fontSize: 13, color: colors.textTertiary }}>They go to Pantry. You can move them after.</p>
          </aside>
        )}
      </div>

      {moving && (
        <MoveItemDialog item={moving} stores={shops.stores} order={shops.aisles} colors={colors} onClose={() => setMoving(null)} onSave={c => move(moving, c)} />
      )}
      {addingStore && (
        <AddStoreDialog colors={colors} onClose={() => setAddingStore(false)} onSave={async n => { await storeAction(() => shops.add(n)); }} />
      )}
      {editingStore && current && (
        <StoreSettingsDialog store={current} colors={colors} onClose={() => setEditingStore(false)}
          onSave={async c => { await storeAction(() => shops.update(current.id, c)); }}
          onDelete={() => removeStore(current.id, current.name)} />
      )}

      {basket.length > 0 && (
        <div className="pp-sl-bar" style={{ background: colors.background, borderTop: `1px solid ${colors.border}` }}>
          {putButton({ width: '100%', minHeight: 52, borderRadius: 999 })}
        </div>
      )}
    </div>
  );
}

export default ShoppingListPage;
