import { describe, it, expect } from 'vitest';
import { extractIngredientName } from './helpers';

describe('extractIngredientName', () => {
  it('reads a structured ingredient by its item', () => {
    expect(extractIngredientName({ quantity: 3, unit: 'cup', item: 'basmati rice', notes: null })).toBe('Basmati rice');
  });
  it('still prefers name, then note', () => {
    expect(extractIngredientName({ name: 'yogurt', item: 'ignored' })).toBe('Yogurt');
    expect(extractIngredientName({ note: '2 cups flour' })).toBe('Flour');
  });
  it('strips amounts and prep words from a plain string', () => {
    expect(extractIngredientName('2 tbsp ghee')).toBe('Ghee');
  });
});
