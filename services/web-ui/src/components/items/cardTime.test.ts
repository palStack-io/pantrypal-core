import { describe, it, expect } from 'vitest';
import { span, line, familyOf, pictureFor } from './cardTime';

const D = new Date(2026, 11, 2);

describe('span (the shelf tag)', () => {
  it.each([
    [null, null],
    [-3, { num: '3', unit: 'ago' }],
    [0, { num: null, unit: 'today' }],
    [1, { num: '1', unit: 'days' }],
    [13, { num: '13', unit: 'days' }],
    [14, { num: '2', unit: 'weeks' }],
    [59, { num: '8', unit: 'weeks' }],
    [60, { num: '2', unit: 'months' }],
    [400, { num: '13', unit: 'months' }],
    [730, { num: '2', unit: 'years' }],
  ])('%s days', (days, want) => expect(span(days as number | null)).toEqual(want));
});

describe('line (the house voice)', () => {
  it('fresh items get no line: the tag says enough', () => {
    expect(line({ expiry_date: '2026-12-30' }, 20, 'fresh', D)).toBeNull();
  });
  it('a use-by date is about safety: "Use by"', () => {
    expect(line({ expiry_date: 'x', date_kind: 'use_by' }, 3, 'urgent', D)).toEqual({ key: 'useBy', day: D });
    expect(line({ expiry_date: 'x', date_kind: 'use_by' }, 0, 'urgent', D)).toEqual({ key: 'useToday' });
  });
  it('best-before and unknown dates are about quality: "At its best until"', () => {
    expect(line({ expiry_date: 'x', date_kind: 'best_before' }, 5, 'soon', D)).toEqual({ key: 'bestUntil', day: D });
    expect(line({ expiry_date: 'x' }, 0, 'urgent', D)).toEqual({ key: 'bestToday' });
  });
  it('an estimated date says "about"', () => {
    expect(line({ expiry_date: 'x', date_source: 'estimate' }, 4, 'soon', D)).toEqual({ key: 'bestUntilAbout', day: D });
  });
  it('a passed date counts the days', () => {
    expect(line({ expiry_date: 'x' }, -2, 'expired', D)).toEqual({ key: 'passed', count: 2 });
  });
});

describe('familyOf and pictureFor', () => {
  it('maps categories to colour families, unknown to pantry', () => {
    expect(familyOf('Produce')).toBe('produce');
    expect(familyOf('Meat & Seafood')).toBe('meat');
    expect(familyOf('Wine & Spirits')).toBe('drinks');
    expect(familyOf('Something new')).toBe('pantry');
    expect(familyOf(null)).toBe('pantry');
  });
  it('own photo, then the shipped picture (one Gouache set for both themes), else none', () => {
    expect(pictureFor({ image_url: '/x.jpg', picture_key: 'milk' }, false)).toEqual({ src: '/x.jpg', own: true });
    expect(pictureFor({ picture_key: 'milk' }, false)).toEqual({ src: '/pictures/v4/milk.webp', own: false });
    expect(pictureFor({ picture_key: 'milk' }, true)).toEqual({ src: '/pictures/v4/milk.webp', own: false });
    expect(pictureFor({}, true)).toBeNull();
  });
});
