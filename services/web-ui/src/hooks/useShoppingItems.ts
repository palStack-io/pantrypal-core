import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getShoppingList,
  addShoppingItem,
  updateShoppingItem,
  deleteShoppingItem,
  clearCheckedShoppingItems,
  importCheckedToInventory as apiImportChecked,
  suggestLowStock as apiSuggestLowStock,
} from '../api';
import type { ShoppingItem, ShoppingActionResult } from '../types';
import { apiErrorMessage } from '../utils/apiError';
import {
  enqueue, resolveTemp, overlay, sameList, isNoAnswer, statusOf, loadQueue, saveQueue, newClientId,
  type Op, type ItemId, type Changes,
} from './shopSync';

export interface UseShoppingItemsReturn {
  items: ShoppingItem[];
  loading: boolean;
  error: string | null;
  /** No answer from the server: changes wait in this browser and go when it answers again. */
  offline: boolean;
  /** Changes still waiting to be saved. */
  pending: number;
  /** Changes the server refused while the queue was sent (cleared when read). */
  dropped: number;
  ackDropped: () => void;
  addItem: (itemData: Partial<ShoppingItem>) => Promise<ShoppingItem>;
  updateItem: (itemId: ItemId, updates: Changes) => Promise<ShoppingItem>;
  deleteItem: (itemId: ItemId) => () => void;
  toggleChecked: (itemId: ItemId) => Promise<void>;
  clearChecked: () => () => void;
  importCheckedToInventory: () => Promise<ShoppingActionResult>;
  suggestLowStock: () => Promise<ShoppingActionResult>;
  refetch: () => Promise<void>;
}

/** How often the list asks for the household's changes while it is on screen. */
/** Core has one household, so one saved queue (the key hosted uses for a pantry id). */
const HOUSEHOLD = 'household';
export const LIVE_MS = 5000;
/** A change the server keeps failing (5xx) is given up after this many tries, so it cannot stall the queue. */
const MAX_TRIES = 10;
const UNDO_DELAY_MS = 5000;

/**
 * The shopping list, live and patient (2026-12-08).
 *
 * Live: while the page is visible it reads the list every LIVE_MS, and at once on focus, on coming back to the tab
 * and when the browser says it is online. An answer is dropped if a change of ours started after the read did (it
 * would undo that change on screen), and the page re-renders only when the list really changed.
 *
 * Patient: a change that gets no answer at all waits in a queue (shopSync.ts), saved in this browser, shown on screen as
 * done, and sent in order once the server answers again. Only changes that say their end state go in the queue: add,
 * tick, quantity, store and aisle, remove. Putting the basket in the pantry, clearing it and "running low" need the
 * server and are turned off offline by the page.
 */
export function useShoppingItems(): UseShoppingItemsReturn {
  const [server, setServer] = useState<ShoppingItem[]>([]);
  const [ops, setOps] = useState<Op[]>([]);
  const [hidden, setHidden] = useState<ReadonlySet<ItemId>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOfflineState] = useState(false);
  // Read through a ref too: an undo timer runs a change made in an older render, whose `offline` may be stale.
  const offlineRef = useRef(false);
  const setOffline = useCallback((v: boolean) => { offlineRef.current = v; setOfflineState(v); }, []);
  const [dropped, setDropped] = useState(0);

  // Core has one household: one queue in this browser, under a fixed key.
  const pantryRef = useRef<string | null>(HOUSEHOLD);
  const opsRef = useRef<Op[]>([]);
  const seq = useRef(0);          // bumped by every change we make; a read that started before it is stale
  const busy = useRef(0);         // our own requests in flight
  // A queued add's temporary id, once the server gave it a real one: a remove or change still holding the old id
  // (an undo timer, a row on screen) is pointed at the real row.
  const flushing = useRef(false);
  const resolved = useRef(new Map<string, number>());
  const realId = (id: ItemId): ItemId => (typeof id === 'string' ? resolved.current.get(id) ?? id : id);
  const abortRef = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const tries = useRef(new Map<string, number>()); // 5xx answers per queued change

  const setQueue = useCallback((next: Op[] | ((prev: Op[]) => Op[])) => {
    const value = typeof next === 'function' ? next(opsRef.current) : next;
    opsRef.current = value;
    setOps(value);
    // An unmounted list never writes the saved queue: the open one (or sign-out) owns it now.
    if (pantryRef.current && alive.current) saveQueue(pantryRef.current, value);
  }, []);

  const putServer = useCallback((next: ShoppingItem[]) => {
    setServer(prev => (sameList(prev, next) ? prev : next));
  }, []);

  /** Run one of our own requests: reads that started before it are stale once it is sent. */
  const track = useCallback(async <T,>(run: () => Promise<T>): Promise<T> => {
    seq.current += 1;
    busy.current += 1;
    try { return await run(); } finally { busy.current -= 1; seq.current += 1; }
  }, []);

  const fetchItems = useCallback(async (silent = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const started = seq.current;
    try {
      if (!silent) setLoading(true);
      const data = await getShoppingList(controller.signal, silent);
      if (seq.current !== started || busy.current > 0 || flushing.current) return; // a change of ours is newer
      putServer(data);
      setError(null);
      setOffline(false);
    } catch (err) {
      if (controller.signal.aborted || (err as { code?: string })?.code === 'ERR_CANCELED') return;
      if (isNoAnswer(err)) { setOffline(true); if (!silent) setError(apiErrorMessage(err, "We couldn't load your shopping list. Try again in a moment.")); return; }
      if (!silent) setError(apiErrorMessage(err, "We couldn't load your shopping list. Try again in a moment."));
    } finally {
      if (!controller.signal.aborted && !silent) setLoading(false);
    }
  }, [putServer]);

  /** Send the queue in order. Stops at the first change that gets no answer (still offline) or a 401 (signed out). */
  const flush = useCallback(async () => {
    if (flushing.current || !opsRef.current.length) return;
    flushing.current = true;
    let refused = 0;
    try {
      // Ask the server something first: an answer means the signal is back, so the page says "Saving" rather than
      // "No signal" while the queue goes out. (Hosted asks for the active pantry here; Core has one household.)
      try {
        await getShoppingList(null, true);
        setOffline(false);
      } catch (err) {
        if (isNoAnswer(err)) setOffline(true);
        return;
      }
      // A list that was left stops after the change in hand: the page opened next picks up what is saved.
      while (opsRef.current.length && alive.current) {
        const op = opsRef.current[0];
        try {
          if (op.kind === 'add') {
            setQueue(q => q.map(o => (o === op ? { ...op, sending: true } : o)));
            const saved = await addShoppingItem({ ...op.data, client_id: op.cid });
            setServer(prev => [saved, ...prev.filter(i => i.id !== saved.id)]);
            resolved.current.set(op.cid, Number(saved.id));
            setHidden(prev => (prev.has(op.cid) ? new Set([...prev, Number(saved.id)]) : prev)); // removed meanwhile, waiting out its undo
            // The server makes every new item unticked: a tick folded into the add goes after it as its own change.
            // Unless a change queued behind the add (made while it was on its way) already says otherwise.
            setQueue(q => {
              const later = q.some(o => o.kind !== 'add' && o.id === op.cid && (o.kind === 'delete' || 'checked' in o.changes));
              const tick: Op[] = op.data.checked && !saved.checked && !later ? [{ kind: 'update', id: Number(saved.id), changes: { checked: true } }] : [];
              return [...tick, ...resolveTemp(q, op.cid, Number(saved.id))];
            });
          } else {
            // Marked as on its way, so a change made meanwhile queues behind it instead of folding into it.
            const sent = { ...op, sending: true };
            setQueue(q => q.map(o => (o === op ? sent : o)));
            if (op.kind === 'update') {
              const saved = await updateShoppingItem(op.id, op.changes);
              setServer(prev => prev.map(i => (i.id === saved.id ? saved : i)));
            } else {
              await deleteShoppingItem(op.id);
              setServer(prev => prev.filter(i => i.id !== op.id));
            }
            setQueue(q => q.filter(o => o !== sent));
          }
        } catch (err) {
          const status = statusOf(err);
          const serverFault = status !== undefined && status >= 500;
          const key = op.kind === 'add' ? `add:${op.cid}` : `${op.kind}:${op.id}`;
          const giveUp = serverFault && (tries.current.get(key) ?? 0) + 1 >= MAX_TRIES;
          if ((isNoAnswer(err) || status === 401 || serverFault) && !giveUp) {
            if (serverFault) tries.current.set(key, (tries.current.get(key) ?? 0) + 1);
            setQueue(q => q.map(o => (o === q[0] ? { ...o, sending: false } : o)));
            if (isNoAnswer(err)) setOffline(true);
            return;
          }
          // 404: already gone (someone else removed it), which is what a delete wanted and makes an update moot.
          if (status !== 404) refused += 1;
          // A refused add takes the changes queued behind it for the same item along: that item never existed.
          setQueue(q => (op.kind === 'add'
            ? q.filter(o => !(o.kind === 'add' && o.cid === op.cid) && !(o.kind !== 'add' && o.id === op.cid))
            : q.filter(o => o !== q[0])));
        }
      }
      setOffline(false);
    } finally {
      flushing.current = false;
      seq.current += 1;
      if (refused && alive.current) setDropped(n => n + refused);
    }
    if (alive.current) await fetchItems(true);
  }, [fetchItems, setQueue]);

  // First load: the saved queue, then the list; anything left from last time goes out.
  useEffect(() => {
    alive.current = true;
    (async () => {
      const saved = loadQueue(HOUSEHOLD);
      opsRef.current = saved;
      setOps(saved);
      await fetchItems();
      if (alive.current && opsRef.current.length) void flush();
    })();
    return () => { alive.current = false; abortRef.current?.abort(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Live: read on a timer while visible, and at once on focus, return to the tab and coming online.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState !== 'visible') return;
      if (opsRef.current.length) void flush(); else void fetchItems(true);
    };
    const id = window.setInterval(tick, LIVE_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
    window.addEventListener('focus', tick);
    window.addEventListener('online', tick);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', tick);
      window.removeEventListener('online', tick);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [fetchItems, flush]);

  const items = useMemo(() => overlay(server, ops, hidden), [server, ops, hidden]);
  const queueing = () => pantryRef.current !== null;

  /** Send a change now, or queue it when there is no answer (or we already know there is none). */
  const change = async (op: Exclude<Op, { kind: 'add' }>, send: () => Promise<ShoppingItem | void>) => {
    const isTemp = typeof op.id === 'string' && opsRef.current.some(o => o.kind === 'add' && o.cid === op.id);
    if (queueing() && (offlineRef.current || isTemp || opsRef.current.length)) { setQueue(q => enqueue(q, op)); return; }
    try {
      return await track(send);
    } catch (err) {
      if (queueing() && isNoAnswer(err)) { setOffline(true); setQueue(q => enqueue(q, op)); return; }
      throw err;
    }
  };

  const addItem = async (itemData: Partial<ShoppingItem>): Promise<ShoppingItem> => {
    const cid = newClientId();
    const queued = (): ShoppingItem => {
      setQueue(q => enqueue(q, { kind: 'add', cid, data: itemData }));
      return { quantity: 1, checked: false, ...itemData, id: cid, client_id: cid, name: itemData.name ?? '' };
    };
    if (queueing() && (offlineRef.current || opsRef.current.length)) return queued();
    try {
      const saved = await track(() => addShoppingItem({ ...itemData, client_id: cid }));
      setServer(prev => [saved, ...prev.filter(i => i.id !== saved.id)]);
      return saved;
    } catch (err) {
      if (queueing() && isNoAnswer(err)) { setOffline(true); return queued(); }
      throw err;
    }
  };

  const updateItem = async (rawId: ItemId, updates: Changes): Promise<ShoppingItem> => {
    const itemId = realId(rawId);
    const saved = await change({ kind: 'update', id: itemId, changes: updates }, () => updateShoppingItem(itemId, updates));
    if (saved) { setServer(prev => prev.map(i => (i.id === itemId ? saved : i))); return saved; }
    return { ...(items.find(i => i.id === itemId) as ShoppingItem), ...updates };
  };

  const toggleChecked = async (itemId: ItemId): Promise<void> => {
    const item = items.find(i => i.id === itemId) ?? items.find(i => i.id === realId(itemId));
    if (!item) return;
    await updateItem(itemId, { checked: !item.checked }); // the end state, so a resend is harmless
  };

  const hide = (ids: ItemId[]) => setHidden(prev => new Set([...prev, ...ids]));
  const unhide = (ids: ItemId[]) => setHidden(prev => { const n = new Set(prev); ids.forEach(i => n.delete(i)); return n; });

  // Remove waits out the undo toast, hidden from every live read meanwhile, then sends (or queues) the delete.
  const deleteItem = (itemId: ItemId): () => void => {
    hide([itemId]);
    let cancelled = false;
    const timeoutId = setTimeout(async () => {
      if (cancelled) return;
      const id = realId(itemId); // a queued add may have reached the server during the undo
      // A queued add that the server refused meanwhile never existed: nothing to delete.
      if (typeof id === 'string' && !opsRef.current.some(o => o.kind === 'add' && o.cid === id)) { unhide([itemId]); return; }
      try {
        await change({ kind: 'delete', id }, () => deleteShoppingItem(id));
        setServer(prev => prev.filter(i => i.id !== id));
      } catch (err) {
        if (statusOf(err) === 404) setServer(prev => prev.filter(i => i.id !== id));
      } finally {
        unhide([itemId, id]);
      }
    }, UNDO_DELAY_MS);
    return () => { cancelled = true; clearTimeout(timeoutId); unhide([itemId, realId(itemId)]); };
  };

  // Clearing the basket needs the server (the page turns it off offline); it waits out its undo the same way.
  const clearChecked = (): () => void => {
    const ids = items.filter(i => i.checked).map(i => i.id);
    hide(ids);
    let cancelled = false;
    const timeoutId = setTimeout(async () => {
      if (cancelled) return;
      try {
        await track(() => clearCheckedShoppingItems());
        setServer(prev => prev.filter(i => !ids.includes(i.id)));
      } catch { /* the items come back below */ }
      finally { unhide(ids); }
    }, UNDO_DELAY_MS);
    return () => { cancelled = true; clearTimeout(timeoutId); unhide(ids); };
  };

  const importCheckedToInventory = async (): Promise<ShoppingActionResult> => {
    const result = await track(() => apiImportChecked());
    setServer(prev => prev.filter(i => !i.checked));
    return result;
  };

  const suggestLowStock = async (): Promise<ShoppingActionResult> => {
    const result = await track(() => apiSuggestLowStock());
    await fetchItems(true);
    return result;
  };

  return {
    items, loading, error, offline, pending: ops.length, dropped, ackDropped: () => setDropped(0),
    addItem, updateItem, deleteItem, toggleChecked, clearChecked, importCheckedToInventory, suggestLowStock,
    refetch: () => fetchItems(),
  };
}
