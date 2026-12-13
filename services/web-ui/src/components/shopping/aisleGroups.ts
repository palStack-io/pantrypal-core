import type { ShoppingItem, ShopStore } from '../../types';

/**
 * How the list is laid out (2026-12-08, the pick: option A, "pick the store, walk its aisles"). Pure.
 *
 * - At a store: the items for that store and the ones for any store, grouped by aisle in that store's order. Items
 *   for another store fold away at the bottom, one group per store ("2 for Costco").
 * - At "any store": everything, grouped by aisle in the default order.
 * Empty aisles are left out. An item whose aisle the order does not know goes in "other".
 */
export const ANY = 'any' as const;
export type StoreChoice = number | typeof ANY;

export interface AisleGroup { aisle: string; items: ShoppingItem[] }
export interface ElsewhereGroup { store: ShopStore; items: ShoppingItem[] }

const OTHER = 'other';

export function groupByAisle(items: ShoppingItem[], order: string[]): AisleGroup[] {
  const known = new Set(order);
  const by = new Map<string, ShoppingItem[]>();
  for (const it of items) {
    const key = it.aisle && known.has(it.aisle) ? it.aisle : OTHER;
    by.set(key, [...(by.get(key) ?? []), it]);
  }
  const keys = order.includes(OTHER) ? order : [...order, OTHER];
  return keys.filter(k => by.has(k)).map(k => ({ aisle: k, items: by.get(k)! }));
}

export function layout(items: ShoppingItem[], stores: ShopStore[], defaultOrder: string[], at: StoreChoice):
  { groups: AisleGroup[]; elsewhere: ElsewhereGroup[] } {
  const store = at === ANY ? undefined : stores.find(s => s.id === at);
  if (!store) return { groups: groupByAisle(items, defaultOrder), elsewhere: [] };
  const here = items.filter(i => i.store_id == null || i.store_id === store.id || !stores.some(s => s.id === i.store_id));
  const elsewhere = stores
    .filter(s => s.id !== store.id)
    .map(s => ({ store: s, items: items.filter(i => i.store_id === s.id) }))
    .filter(g => g.items.length > 0);
  return { groups: groupByAisle(here, store.aisle_order), elsewhere };
}

/** How many unticked items a store chip stands for: its own and the ones for any store. */
export function countFor(items: ShoppingItem[], stores: ShopStore[], at: StoreChoice): number {
  if (at === ANY) return items.length;
  return items.filter(i => i.store_id == null || i.store_id === at || !stores.some(s => s.id === i.store_id)).length;
}

/** Move one aisle up (-1) or down (+1) in an order; out of range leaves it as it was. */
export function moveAisle(order: string[], aisle: string, by: -1 | 1): string[] {
  const i = order.indexOf(aisle);
  const j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return order;
  const next = [...order];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
