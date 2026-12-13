import type { DateEstimate, Item } from '../../types';

/** "1 to 2 weeks", "6 months", "3 to 5 days": FoodKeeper's own units back from the days we store. */
export function rangeText([lo, hi]: [number, number]): string {
  const unit = [lo, hi].every(n => n % 365 === 0) ? ['years', 365]
    : [lo, hi].every(n => n % 30 === 0) ? ['months', 30]
    : [lo, hi].every(n => n % 7 === 0) ? ['weeks', 7]
    : ['days', 1];
  const [key, size] = unit as [string, number];
  const a = lo / size, b = hi / size;
  return a === b
    ? (({"days": (a === 1 ? `${a} day` : `${a} days`), "weeks": (a === 1 ? `${a} week` : `${a} weeks`), "months": (a === 1 ? `${a} month` : `${a} months`), "years": (a === 1 ? `${a} year` : `${a} years`)}) as Record<string, string>)[key] ?? ''
    : (({"days": (b === 1 ? `${a} to ${b} day` : `${a} to ${b} days`), "months": (b === 1 ? `${a} to ${b} month` : `${a} to ${b} months`), "weeks": (b === 1 ? `${a} to ${b} week` : `${a} to ${b} weeks`), "years": (b === 1 ? `${a} to ${b} year` : `${a} to ${b} years`)}) as Record<string, string>)[String(key)] ?? '';
}

/** The FoodKeeper product's name in the reader's language when FoodKeeper has one. */
export function productName(e: DateEstimate, lang = 'en'): string {
  const es = lang.startsWith('es');
  const name = (es && e.product.name_es) || e.product.name;
  const sub = (es && e.product.sub_es) || e.product.sub;
  return sub ? `${name} (${sub})` : name;
}

/** Dates set from USDA FoodKeeper (an add estimate, Opened it, the freezer) stay "about" until someone types one. */
const ESTIMATED_SOURCES = new Set(['estimate', 'opened', 'freezer']);
export const isEstimated = (item: Pick<Item, 'date_source'>): boolean => ESTIMATED_SOURCES.has(item.date_source ?? '');
