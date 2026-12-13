import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { buildRows, countRows, readiness, formatQty } from './recipeDetailModel';
import type { Recipe } from './types';

// The demo's biryani as the API returned it on 2026-12-03 (trimmed).
const biryani: Recipe = {
  id: 'r1', name: "Priya's Chicken Biryani", match_percentage: 30, servings: 6,
  ingredients: [
    { quantity: 3, unit: 'cup', item: 'basmati rice', notes: null },
    { quantity: 2, unit: 'lb', item: 'chicken thighs', notes: null },
    { quantity: 1, unit: 'cup', item: 'yogurt', notes: null },
    { quantity: 2, unit: null, item: 'onions', notes: 'sliced' },
    { quantity: 1, unit: 'pinch', item: 'saffron', notes: null, scalable: false },
    { quantity: 0.5, unit: 'cup', item: 'cilantro', notes: 'chopped' },
  ],
  ingredient_matches: [
    { name: 'basmati rice', status: 'partial', pantry_item_name: 'Rice (Bulk)', expiry_date: '2028-12-01T00:00:00' },
    { name: 'chicken thighs', status: 'missing' },
    { name: 'yogurt', status: 'partial', pantry_item_name: 'Greek Yogurt', expiry_date: '2026-11-29T00:00:00' },
    { name: 'onions', status: 'available', pantry_item_name: 'Onions', expiry_date: '2027-01-01T00:00:00' },
    { name: 'saffron', status: 'missing' },
    { name: 'cilantro', status: 'partial', pantry_item_name: 'Fresh Herbs - Cilantro', expiry_date: '2026-12-05T00:00:00' },
  ],
};

beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 3, 12)); });
afterAll(() => { vi.useRealTimers(); });

describe('buildRows', () => {
  it('gives each structured ingredient its own match status (not all "have")', () => {
    const rows = buildRows(biryani, 1);
    expect(rows.map(r => r.status)).toEqual(['check', 'buy', 'check', 'have', 'buy', 'check']);
    expect(countRows(rows)).toMatchObject({ have: 1, check: 3, buy: 2 });
  });

  it('marks a past pantry date as expired, not expiring', () => {
    const yogurt = buildRows(biryani, 1)[2];
    expect(yogurt.expiry).toBe('expired');
    expect(yogurt.pantryItem).toBe('Greek Yogurt');
    expect(buildRows(biryani, 1)[5].expiry).toBe('soon');
    expect(buildRows(biryani, 1)[0].expiry).toBeNull();
  });

  it('turns an expired "available" item into a check', () => {
    const r: Recipe = { ...biryani, ingredient_matches: [{ name: 'onions', status: 'available', pantry_item_name: 'Onions', expiry_date: '2026-11-01' }], ingredients: [{ quantity: 2, item: 'onions' }] };
    expect(buildRows(r, 1)[0]).toMatchObject({ status: 'check', expiry: 'expired' });
  });

  it('scales amounts but keeps a non-scalable one and flags it', () => {
    const rows = buildRows(biryani, 2);
    expect(rows[0].amount).toBe('6 cup');
    expect(rows[5].amount).toBe('1 cup');
    expect(rows[4]).toMatchObject({ amount: '1 pinch', unscaled: true });
  });

  it('says nothing about the pantry when the recipe was never matched', () => {
    const rows = buildRows({ ...biryani, ingredient_matches: [] }, 1);
    expect(rows.every(r => r.status === 'unknown')).toBe(true);
    expect(readiness({ ...biryani, ingredient_matches: [] }, rows)).toBeNull();
  });

  it('reads plain-string ingredients', () => {
    const r: Recipe = { id: 2, name: 'x', ingredients: ['2 tbsp ghee'], ingredient_matches: [{ name: 'ghee', status: 'missing' }] };
    expect(buildRows(r, 1)[0]).toMatchObject({ name: '2 tbsp ghee', status: 'buy' });
  });
});

describe('readiness and formatQty', () => {
  it('uses the server match figure', () => { expect(readiness(biryani, buildRows(biryani, 1))).toBe(30); });
  it('writes fractions', () => { expect(formatQty(0.5)).toBe('½'); expect(formatQty(1.25)).toBe('1 ¼'); expect(formatQty(2)).toBe('2'); });
});
