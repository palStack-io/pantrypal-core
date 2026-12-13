import { describe, it, expect } from 'vitest';
import { parseTypedList, linesFromEstimates, toConfirmItems } from './addShop';
import type { ReviewItem } from './types';

describe('one way to add a shop (research wave 5)', () => {
  it('a typed list is one item per line, with an optional leading count', () => {
    expect(parseTypedList('2 milk\neggs\n\n  3x bananas  \n- bread')).toEqual([
      { name: 'milk', quantity: 2 }, { name: 'eggs', quantity: 1 }, { name: 'bananas', quantity: 3 }, { name: 'bread', quantity: 1 },
    ]);
    expect(parseTypedList('   \n\n')).toEqual([]);
  });

  it('caps a typed list at 100 lines', () => {
    expect(parseTypedList(Array.from({ length: 150 }, (_, i) => `item ${i}`).join('\n'))).toHaveLength(100);
  });

  it('an estimate becomes an "about" date the person can keep, with its source', () => {
    const [a, b] = linesFromEstimates([{ name: 'milk', quantity: 2 }, { name: 'zorbo', quantity: 1 }], [
      { price: { cents: 411, unit: 'gallon', source: 'yours', as_of: '2026-09' },
        date: { expiry_date: '2026-10-30', source: 'foodkeeper', rough: false, foodkeeper_id: 27 } },
      { price: null, date: null },
    ]);
    expect(a.expiry_date).toBe('2026-10-30');
    expect(a.date_source).toBe('estimate');
    expect(a.foodkeeper_id).toBe(27);
    expect(a.line_total_cents).toBeNull();          // an estimated price is a hint, never recorded as paid
    expect(b.expiry_date).toBeNull();
    expect(b.date_source).toBeNull();
  });

  it('the confirm payload keeps where each date came from and drops deleted lines', () => {
    const items: ReviewItem[] = [
      { name: 'Yogurt', brand: null, category: 'Dairy', quantity: 1, expiry_date: '2026-10-30', duplicate_of: null,
        action: 'add', deleted: false, date_source: 'estimate', foodkeeper_id: 33, location: 'Refrigerator' },
      { name: 'Gone', brand: null, category: 'Dairy', quantity: 1, expiry_date: null, duplicate_of: null,
        action: 'add', deleted: true },
    ];
    const sent = toConfirmItems(items);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ name: 'Yogurt', date_source: 'estimate', foodkeeper_id: 33, location: 'Refrigerator' });
  });
});

describe('review findings (research wave 5)', () => {
  it('a typed line takes the category and place the server assumed', () => {
    const [a] = linesFromEstimates([{ name: 'yogurt', quantity: 1 }], [
      { price: null, date: { expiry_date: '2026-10-30', source: 'foodkeeper', rough: false, foodkeeper_id: 33 },
        category: 'Dairy', location: 'Refrigerator' },
    ]);
    expect(a.category).toBe('Dairy');
    expect(a.location).toBe('Refrigerator');
  });
});

describe('where a paid price came from (persona walk 2026-10-24)', () => {
  const base = { brand: null, category: 'Dairy', location: null, quantity: 1, expiry_date: null, duplicate_of: null,
    action: 'add' as const, deleted: false };
  it('a price typed on a typed list is sent as typed, never receipt', () => {
    const [line] = linesFromEstimates([{ name: 'Whole milk', quantity: 1 }], [{ price: null, date: null }]);
    const out = toConfirmItems([{ ...line, line_total_cents: 399 }]);
    expect(out[0].price_source).toBe('typed');
  });
  it('a price read off the receipt stays receipt; no price, no source', () => {
    const out = toConfirmItems([
      { ...base, name: 'Eggs', line_total_cents: 299, price_source: 'receipt' },
      { ...base, name: 'Bread', line_total_cents: null },
    ]);
    expect(out.map((o) => o.price_source)).toEqual(['receipt', null]);
  });
});
