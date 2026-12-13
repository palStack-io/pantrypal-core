import { describe, it, expect } from 'vitest';
import {
  emptyDraft,
  validateDraft,
  isUncertain,
  parseIngredientLine,
  parseIngredientBlock,
  parseStepBlock,
  draftToCreatePayload,
  draftFromApi,
} from './recipeDraft';

describe('validateDraft', () => {
  it('requires only a name', () => {
    const d = emptyDraft();
    expect(validateDraft(d).valid).toBe(false);

    d.name = 'Soup';
    const r = validateDraft(d);
    expect(r.valid).toBe(true);
    expect(r.errors.name).toBeUndefined();
  });

  it('warns about missing ingredients and steps without blocking the save', () => {
    const d = { ...emptyDraft(), name: 'Soup' };
    const r = validateDraft(d);
    expect(r.valid).toBe(true);
    expect(r.warnings).toEqual(['No ingredients yet.', 'No steps yet.']);
  });

  it('treats whitespace-only names as missing', () => {
    expect(validateDraft({ ...emptyDraft(), name: '   ' }).valid).toBe(false);
  });
});

describe('isUncertain', () => {
  it('matches flagged dotted paths exactly', () => {
    const d = { ...emptyDraft('photo'), uncertainFields: ['name', 'ingredients.2.quantity'] };
    expect(isUncertain(d, 'name')).toBe(true);
    expect(isUncertain(d, 'ingredients.2.quantity')).toBe(true);
    expect(isUncertain(d, 'ingredients.1.quantity')).toBe(false);
  });
});

describe('parseIngredientLine', () => {
  const cases: [string, Partial<ReturnType<typeof parseIngredientLine>>][] = [
    ['2 cups flour', { quantity: '2', unit: 'cup', item: 'flour' }],
    ['1 1/2 tsp salt', { quantity: '1 1/2', unit: 'tsp', item: 'salt' }],
    ['¾ cup sugar', { quantity: '¾', unit: 'cup', item: 'sugar' }],
    ['3/4 lb beef', { quantity: '3/4', unit: 'lb', item: 'beef' }],
    ['2.5 kg potatoes', { quantity: '2.5', unit: 'kg', item: 'potatoes' }],
    ['3 cloves garlic', { quantity: '3', unit: 'clove', item: 'garlic' }],
    ['2 eggs', { quantity: '2', unit: '', item: 'eggs' }],
    ['two eggs', { quantity: '2', unit: '', item: 'eggs' }],
    ['1 tbsp. olive oil', { quantity: '1', unit: 'tbsp', item: 'olive oil' }],
    ['2 cups of milk', { quantity: '2', unit: 'cup', item: 'milk' }],
  ];

  it.each(cases)('parses %s', (input, expected) => {
    expect(parseIngredientLine(input)).toMatchObject(expected as object);
  });

  it('strips bullets', () => {
    expect(parseIngredientLine('- 2 cups flour')).toMatchObject({ quantity: '2', item: 'flour' });
    expect(parseIngredientLine('• 1 onion')).toMatchObject({ quantity: '1', item: 'onion' });
  });

  it('keeps the low end of a range', () => {
    expect(parseIngredientLine('1-2 tbsp honey')).toMatchObject({ quantity: '1', unit: 'tbsp', item: 'honey' });
  });

  it('splits a trailing preparation note on a comma', () => {
    expect(parseIngredientLine('2 cups flour, sifted')).toMatchObject({
      quantity: '2', unit: 'cup', item: 'flour', notes: 'sifted',
    });
  });

  it('splits a parenthesised note', () => {
    expect(parseIngredientLine('1 onion (finely diced)')).toMatchObject({
      quantity: '1', item: 'onion', notes: 'finely diced',
    });
  });

  it('keeps an unparseable line as a plain item rather than dropping it', () => {
    expect(parseIngredientLine('Salt to taste')).toMatchObject({ quantity: '', unit: '', item: 'Salt to taste' });
  });

  it('does not treat a unit word as a unit when no quantity precedes it', () => {
    expect(parseIngredientLine('cup of tea')).toMatchObject({ quantity: '', unit: '', item: 'cup of tea' });
  });

  it('returns null for blank lines', () => {
    expect(parseIngredientLine('')).toBeNull();
    expect(parseIngredientLine('   ')).toBeNull();
  });
});

describe('parseIngredientBlock', () => {
  it('parses a pasted list and skips blanks', () => {
    const rows = parseIngredientBlock('2 cups flour\n\n1 tsp salt\n- 3 eggs\n');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ quantity: '2', unit: 'cup', item: 'flour' });
    expect(rows[2]).toMatchObject({ quantity: '3', item: 'eggs' });
  });
});

describe('parseStepBlock', () => {
  it('strips numbering so the editor does not double up', () => {
    expect(parseStepBlock('1. Preheat oven\n2) Mix flour\nStep 3: Bake')).toEqual([
      'Preheat oven', 'Mix flour', 'Bake',
    ]);
  });

  it('drops blank lines', () => {
    expect(parseStepBlock('Chop\n\n\nStir')).toEqual(['Chop', 'Stir']);
  });
});

describe('draftToCreatePayload', () => {
  it('converts typed quantities to floats and drops empty rows', () => {
    const d = emptyDraft();
    d.name = ' Soup ';
    d.ingredients = [
      { quantity: '¾', unit: 'cup', item: 'flour', notes: 'sifted', scalable: true },
      { quantity: '', unit: '', item: '', notes: '', scalable: true },
    ];
    d.instructions = ['Boil', '  ', 'Serve'];
    d.tags = 'soup, winter , ';

    const p = draftToCreatePayload(d) as any;
    expect(p.name).toBe('Soup');
    expect(p.ingredients).toHaveLength(1);
    expect(p.ingredients[0]).toEqual({
      quantity: 0.75, unit: 'cup', item: 'flour', notes: 'sifted', scalable: true,
    });
    expect(p.instructions).toEqual(['Boil', 'Serve']);
    expect(p.tags).toEqual(['soup', 'winter']);
    expect(p.source).toBe('manual');
  });

  it('sends attribution as author', () => {
    const d = { ...emptyDraft('photo'), name: 'X', attribution: 'Ottolenghi, Simple' };
    expect((draftToCreatePayload(d) as any).author).toBe('Ottolenghi, Simple');
  });

  it('defaults unparseable servings to 4', () => {
    const d = { ...emptyDraft(), name: 'X', servings: '' };
    expect((draftToCreatePayload(d) as any).servings).toBe(4);
  });
});

describe('draftFromApi', () => {
  it('maps a generated draft into editor fields', () => {
    const d = draftFromApi({
      name: 'Stew', description: 'Warm', servings: 6, prep_time: 10, cook_time: 40,
      difficulty: 'Easy', cuisine: 'Irish', tags: ['hearty'],
      ingredients: [{ quantity: 2, unit: 'cup', item: 'stock', scalable: true }],
      instructions: ['Simmer'],
    }, 'ai_generated');

    expect(d.name).toBe('Stew');
    expect(d.servings).toBe('6');
    expect(d.prepTime).toBe('10');
    expect(d.tags).toBe('hearty');
    expect(d.ingredients[0]).toMatchObject({ quantity: '2', unit: 'cup', item: 'stock' });
    expect(d.source).toBe('ai_generated');
  });

  it('parses string ingredients from scrapers into rows', () => {
    const d = draftFromApi({ name: 'X', ingredients: ['2 cups flour'] }, 'url_import');
    expect(d.ingredients[0]).toMatchObject({ quantity: '2', unit: 'cup', item: 'flour' });
  });

  it('keeps site provenance through the round trip', () => {
    const d = draftFromApi({ name: 'X', author: 'Nigel Slater', site_name: 'BBC Good Food' }, 'url_import');
    expect(d.attribution).toBe('Nigel Slater');
    expect(d.siteName).toBe('BBC Good Food');
    const p = draftToCreatePayload(d) as any;
    expect(p.author).toBe('Nigel Slater');
    expect(p.site_name).toBe('BBC Good Food');
  });

  it('carries uncertain_fields through for the photo ramp', () => {
    const d = draftFromApi({ name: 'X', uncertain_fields: ['name'] }, 'photo');
    expect(d.uncertainFields).toEqual(['name']);
    expect(isUncertain(d, 'name')).toBe(true);
  });

  it('falls back to an empty row when the API returns no ingredients', () => {
    const d = draftFromApi({ name: 'X' }, 'photo');
    expect(d.ingredients).toHaveLength(1);
    expect(d.ingredients[0].item).toBe('');
  });
});
