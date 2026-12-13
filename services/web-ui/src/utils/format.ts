/**
 * Number, date and money formatting in one place, in the browser's own locale (Core's text is English;
 * dates and numbers still follow the reader's region). Never build a number, date or currency with a template string.
 *
 * Ported from pantrypal_premium 6d1214c: services/web-ui/src/i18n/format.ts, without the language switch.
 */
const locale = () => (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
const toDate = (d: Date | string | number) => (d instanceof Date ? d : new Date(d));

export const date = (d: Date | string | number, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }) =>
  new Intl.DateTimeFormat(locale(), opts).format(toDate(d));

export const dateTime = (d: Date | string | number) =>
  new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(toDate(d));

/** "in 3 days" / "tomorrow" (numeric: 'auto'). */
export const relativeDays = (n: number) =>
  new Intl.RelativeTimeFormat('en', { numeric: 'auto' }).format(n, 'day');

export const number = (n: number, opts?: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat(locale(), opts).format(n);

export const money = (amount: number, currency: string) =>
  new Intl.NumberFormat(locale(), { style: 'currency', currency }).format(amount);

export const percent = (n: number) =>
  new Intl.NumberFormat(locale(), { style: 'percent', maximumFractionDigits: 0 }).format(n);

export const list = (items: string[]) =>
  new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(items);
