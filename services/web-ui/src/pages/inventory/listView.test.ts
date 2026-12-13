import { describe, it, expect } from 'vitest';
import { listFields, phoneMeta } from './listView';

describe('inventory list view columns (phone fit, 2026-11-30)', () => {
  it('keeps every column on a wide screen', () => {
    expect(listFields(false)).toEqual(['name', 'location', 'category', 'expiry', 'quantity', 'actions']);
  });
  it('keeps name, date and More on a phone; place, kind and quantity move under the name', () => {
    expect(listFields(true)).toEqual(['name', 'expiry', 'actions']);
  });
  it('writes the line under the name', () => {
    expect(phoneMeta({ location: 'Counter', category: 'Produce', quantity: 3 })).toBe('Counter · Produce · ×3');
    expect(phoneMeta({ location: 'Freezer', category: null, quantity: 1 })).toBe('Freezer · ×1');
    expect(phoneMeta({ location: null, category: null, quantity: null })).toBe('');
  });
});
