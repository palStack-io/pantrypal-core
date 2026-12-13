import { describe, it, expect } from 'vitest';
import { groupByAisle, layout, countFor, moveAisle, ANY } from './aisleGroups';
import type { ShoppingItem, ShopStore } from '../../types';

const it_ = (id: number, name: string, aisle: string, store_id: number | null = null): ShoppingItem =>
  ({ id, name, aisle, store_id, checked: false });

const ORDER = ['produce', 'bakery', 'dairy', 'frozen', 'other'];
const tj: ShopStore = { id: 1, name: "Trader Joe's", aisle_order: ['frozen', 'dairy', 'produce', 'bakery', 'other'] };
const costco: ShopStore = { id: 2, name: 'Costco', aisle_order: ORDER };
const items = [
  it_(1, 'Milk', 'dairy'), it_(2, 'Spinach', 'produce', 1), it_(3, 'Peas', 'frozen'),
  it_(4, 'Olive oil', 'pantry', 2), it_(5, 'Paper towels', 'household', 2), it_(6, 'Thing', 'mystery'),
];

describe('groupByAisle', () => {
  it('follows the order and leaves out empty aisles', () => {
    const g = groupByAisle([it_(1, 'Milk', 'dairy'), it_(2, 'Bread', 'bakery'), it_(3, 'Cheese', 'dairy')], ORDER);
    expect(g.map(x => x.aisle)).toEqual(['bakery', 'dairy']);
    expect(g[1].items.map(i => i.name)).toEqual(['Milk', 'Cheese']);
  });
  it('puts an aisle the order does not know in "other"', () => {
    expect(groupByAisle([it_(1, 'Thing', 'mystery')], ORDER)).toEqual([{ aisle: 'other', items: [expect.objectContaining({ name: 'Thing' })] }]);
  });
});

describe('layout', () => {
  it('at a store: its items and any-store items in its aisle order; other stores fold away', () => {
    const { groups, elsewhere } = layout(items, [tj, costco], ORDER, 1);
    expect(groups.map(g => g.aisle)).toEqual(['frozen', 'dairy', 'produce', 'other']);
    expect(elsewhere).toHaveLength(1);
    expect(elsewhere[0].store.name).toBe('Costco');
    expect(elsewhere[0].items.map(i => i.name)).toEqual(['Olive oil', 'Paper towels']);
  });
  it('at any store: everything in the default order', () => {
    const { groups, elsewhere } = layout(items, [tj, costco], ORDER, ANY);
    expect(groups.flatMap(g => g.items)).toHaveLength(6);
    expect(groups[0].aisle).toBe('produce');
    expect(elsewhere).toEqual([]);
  });
  it('treats an item for a store that no longer exists as any store', () => {
    const { groups } = layout([it_(1, 'Rice', 'pantry', 99)], [tj], ORDER, 1);
    expect(groups.flatMap(g => g.items).map(i => i.name)).toEqual(['Rice']);
  });
  it('falls back to any store when the chosen store is gone', () => {
    expect(layout(items, [costco], ORDER, 1).elsewhere).toEqual([]);
  });
});

describe('countFor and moveAisle', () => {
  it('counts a store with the any-store items', () => {
    expect(countFor(items, [tj, costco], 1)).toBe(4);
    expect(countFor(items, [tj, costco], 2)).toBe(5);
    expect(countFor(items, [tj, costco], ANY)).toBe(6);
  });
  it('moves an aisle and stops at the ends', () => {
    expect(moveAisle(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveAisle(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
    expect(moveAisle(['a', 'b', 'c'], 'x', 1)).toEqual(['a', 'b', 'c']);
  });
});
