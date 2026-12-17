/**
 * What the inventory card (option E, 2026-11-29) says about time, and which picture it shows.
 * Pure: everything here is unit-tested in cardTime.test.ts.
 */
import type { Item } from '../../types';
import type { FreshnessState } from '../../colors';

export type Span = { num: string | null; unit: 'today' | 'days' | 'weeks' | 'months' | 'years' | 'ago' };

/** The shelf tag: "3 days", "2 weeks", "4 months", "2 years", "Today", "2 days ago". */
export function span(days: number | null): Span | null {
  if (days === null) return null;
  if (days < 0) return { num: String(-days), unit: 'ago' };
  if (days === 0) return { num: null, unit: 'today' };
  if (days < 14) return { num: String(days), unit: 'days' };
  if (days < 60) return { num: String(Math.floor(days / 7)), unit: 'weeks' };
  if (days < 730) return { num: String(Math.floor(days / 30)), unit: 'months' };
  return { num: String(Math.floor(days / 365)), unit: 'years' };
}

export type Line =
  | { key: 'passed'; count: number }
  | { key: 'useToday' | 'bestToday' }
  | { key: 'useBy' | 'bestUntil' | 'bestUntilAbout'; day: Date }
  | null;

/**
 * The house-voice line (VOICE.md: nudge, never guilt). Only near or past dates get one; a fresh item's tag says enough.
 * A use-by date is about safety, so it says "Use by"; best-before and unknown dates are about quality ("At its best
 * until"). An estimated (FoodKeeper) date says "about".
 */
export function line(item: Pick<Item, 'expiry_date' | 'date_kind' | 'date_source'>, days: number | null, state: FreshnessState, expiry: Date | null): Line {
  if (days === null || expiry === null) return null;
  if (state === 'expired') return { key: 'passed', count: -days };
  if (state !== 'urgent' && state !== 'soon') return null;
  const useBy = item.date_kind === 'use_by';
  if (days === 0) return { key: useBy ? 'useToday' : 'bestToday' };
  if (useBy) return { key: 'useBy', day: expiry };
  return { key: item.date_source === 'estimate' ? 'bestUntilAbout' : 'bestUntil', day: expiry };
}

/** The colour family a category belongs to, for the picture stage's tint when the item has no picture. */
export type Family = 'produce' | 'dairy' | 'meat' | 'seafood' | 'bakery' | 'pantry' | 'frozen' | 'drinks' | 'household';
// i18n-ignore-start: lookup keys are stored category names, not copy
const FAMILY: Record<string, Family> = {
  produce: 'produce', dairy: 'dairy', 'meat & seafood': 'meat', meat: 'meat', seafood: 'seafood', frozen: 'frozen',
  bakery: 'bakery', breakfast: 'pantry', snacks: 'pantry', beverages: 'drinks', 'coffee & tea': 'drinks',
  'wine & spirits': 'drinks', condiments: 'pantry', baking: 'pantry', 'pasta & grains': 'pantry', 'canned goods': 'pantry',
  'oils & vinegar': 'pantry', 'oils & vinegars': 'pantry', spices: 'pantry', deli: 'meat', international: 'pantry',
  household: 'household', cleaning: 'household', 'personal care': 'household', baby: 'household', pets: 'household',
};
// i18n-ignore-end
export const familyOf = (category: string | null | undefined): Family => FAMILY[(category ?? '').trim().toLowerCase()] ?? 'pantry';

/** Version of the shipped picture set: bump with a new set so caches never serve an old picture. */
export const PICTURES_VERSION = 'v4';

/**
 * The picture a card shows: the household's own photo (or a cached barcode photo), then the shipped pantry picture,
 * else none and the card draws its category icon. Since v2 (Gouache, 2026-12-14) there is one picture in both themes:
 * a painting on warm cream, so dark mode shows it as a cream tile. v1 (cream + tint photos), v2 and v3 stay on the server
 * for phone builds that still ask for them.
 */
export function pictureFor(item: Pick<Item, 'image_url' | 'picture_key'>, _isDark: boolean): { src: string; own: boolean } | null {
  if (item.image_url) return { src: item.image_url, own: true };
  if (item.picture_key) return { src: `/pictures/${PICTURES_VERSION}/${item.picture_key}.webp`, own: false };
  return null;
}
