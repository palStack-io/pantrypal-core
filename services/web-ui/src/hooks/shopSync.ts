import type { ShoppingItem } from '../types';

/**
 * The shopping list's offline queue and live merge (2026-12-08, part 2 of store aisles). Pure: the hook keeps the state.
 *
 * - Changes made while the signal is gone wait here, in order, and are saved in localStorage.
 * - Every change says the end state (checked: true, never "toggle"), so sending one twice is harmless.
 * - An add carries a client_id the server dedupes on, so an add whose answer was lost can be sent again.
 * - A queued add's item has its client_id as its id until the server gives it a real one. A change to it folds into
 *   the add while the add is still waiting; once the add is on its way, the change waits behind it and is pointed at
 *   the real id when the answer comes (resolveTemp).
 */
export type ItemId = string | number;
export type Changes = Partial<Pick<ShoppingItem, 'checked' | 'quantity' | 'name' | 'store_id' | 'aisle' | 'notes' | 'brand' | 'category'>>;
export type Op =
  | { kind: 'add'; cid: string; data: Partial<ShoppingItem>; sending?: boolean }
  | { kind: 'update'; id: ItemId; changes: Changes; sending?: boolean }
  | { kind: 'delete'; id: ItemId; sending?: boolean };

/** Put a change in the queue, folding it into what is already there. */
export function enqueue(ops: Op[], op: Op): Op[] {
  if (op.kind === 'add') return [...ops, op];
  const add = ops.findIndex(o => o.kind === 'add' && o.cid === op.id && !o.sending);
  if (add >= 0) {
    const a = ops[add] as Extract<Op, { kind: 'add' }>;
    if (op.kind === 'delete') return ops.filter((o, i) => i !== add && !(o.kind === 'update' && o.id === op.id));
    return ops.map((o, i) => (i === add ? { ...a, data: { ...a.data, ...op.changes } } : o));
  }
  // A change already on its way is never folded into or dropped: it leaves the queue when its answer comes.
  if (op.kind === 'delete') return [...ops.filter(o => !(o.kind === 'update' && o.id === op.id && !o.sending)), op];
  const last = ops.length - 1;
  const prev = ops[last];
  if (prev && prev.kind === 'update' && prev.id === op.id && !prev.sending) {
    return [...ops.slice(0, last), { ...prev, changes: { ...prev.changes, ...op.changes } }];
  }
  return [...ops, op];
}

/** The add for `cid` came back as row `realId`: point every later change at it. */
export function resolveTemp(ops: Op[], cid: string, realId: number): Op[] {
  return ops
    .filter(o => !(o.kind === 'add' && o.cid === cid))
    .map(o => (o.kind !== 'add' && o.id === cid ? { ...o, id: realId } : o));
}

/** What the person sees: the server's list, minus anything waiting out an undo, with the queue laid over it. */
export function overlay(server: ShoppingItem[], ops: Op[], hidden: ReadonlySet<ItemId>): ShoppingItem[] {
  // Hidden rows are taken out at the end: an add whose server row is hidden must still see that row, or it comes back.
  let out = server;
  for (const o of ops) {
    if (o.kind === 'add') {
      if (out.some(i => i.client_id === o.cid)) continue;
      out = [{ quantity: 1, checked: false, ...o.data, id: o.cid, client_id: o.cid, name: o.data.name ?? '' }, ...out];
    } else if (o.kind === 'update') {
      // A change may still name a queued add by its temporary id after the server row (same client_id) arrived.
      out = out.map(i => (i.id === o.id || i.client_id === o.id ? { ...i, ...o.changes } : i));
    } else {
      out = out.filter(i => i.id !== o.id && i.client_id !== o.id);
    }
  }
  return out.filter(i => !hidden.has(i.id));
}

/** The same list, item for item? (A live refresh that changed nothing must not re-render the page.) */
export function sameList(a: ShoppingItem[], b: ShoppingItem[]): boolean {
  return a.length === b.length && JSON.stringify(a) === JSON.stringify(b);
}

/** No answer at all (no signal, server unreachable), as opposed to an answer that said no. */
export function isNoAnswer(err: unknown): boolean {
  const e = err as { response?: unknown; code?: string; name?: string } | null;
  if (!e || e.name === 'CanceledError' || e.code === 'ERR_CANCELED') return false;
  return !e.response;
}

export function statusOf(err: unknown): number | undefined {
  return (err as { response?: { status?: number } } | null)?.response?.status;
}

// ── saved queue (hosted keeps one per pantry; Core has one household) ─────────────────────────────────────────────

const PREFIX = 'pp-shop-queue:';

export function loadQueue(pantryId: string): Op[] {
  try {
    const raw = localStorage.getItem(PREFIX + pantryId);
    const ops = raw ? (JSON.parse(raw) as Op[]) : [];
    // A change that was on its way when the page closed may or may not have landed: send it again (adds are deduped
    // by the server, and updates say their end state).
    return Array.isArray(ops) ? ops.map(o => ({ ...o, sending: false })) : [];
  } catch { return []; }
}

export function saveQueue(pantryId: string, ops: Op[]): void {
  try {
    if (ops.length) localStorage.setItem(PREFIX + pantryId, JSON.stringify(ops));
    else localStorage.removeItem(PREFIX + pantryId);
  } catch { /* private mode: the queue lasts this visit */ }
}

/** Signing out forgets every waiting change in this browser. */
export function clearAllQueues(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) localStorage.removeItem(k);
    }
  } catch { /* nothing to clear */ }
}

export function newClientId(): string {
  try { return crypto.randomUUID(); } catch { return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; }
}
