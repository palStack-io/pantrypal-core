import type { ConfirmItem, LineEstimate } from '../../types';
import type { ReviewItem } from './types';

/**
 * One way to add a shop (research wave 5): a receipt, a typed list (and, on the phone, a run of barcodes) all end on
 * the same review list. These are the pure pieces both modals share.
 */
export const MAX_LINES = 100;

/** "2 milk", "3x bananas", "- bread": one item per line, an optional leading count. */
export function parseTypedList(text: string): { name: string; quantity: number }[] {
  const out: { name: string; quantity: number }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*[-*•]\s*/, '').trim();
    if (!line) continue;
    const m = line.match(/^(\d{1,3})\s*x?\s+(.+)$/i);
    const name = (m ? m[2] : line).trim().slice(0, 200);
    if (!name) continue;
    out.push({ name, quantity: m ? Math.max(1, parseInt(m[1], 10)) : 1 });
    if (out.length >= MAX_LINES) break;
  }
  return out;
}

/** Typed lines plus their estimates as review lines. An estimated price is only a hint: never recorded as paid. */
export function linesFromEstimates(lines: { name: string; quantity: number }[], estimates: LineEstimate[]): ReviewItem[] {
  return lines.map((ln, i) => {
    const est = estimates[i] ?? { price: null, date: null };
    const date = est.date && est.date.expiry_date ? est.date : null;
    return {
      name: ln.name, brand: null, category: est.category ?? 'Uncategorized', location: est.location ?? null,
      quantity: ln.quantity, expiry_date: date ? date.expiry_date : null,
      duplicate_of: null, action: 'add', deleted: false, estimate: est,
      date_source: date ? 'estimate' : null, foodkeeper_id: date ? date.foodkeeper_id : null,
      line_total_cents: null, price_quantity: null,
    };
  });
}

/** The reviewed lines as the confirm payload (receipt and typed list alike). */
export function toConfirmItems(items: ReviewItem[]): ConfirmItem[] {
  return items.filter((item) => !item.deleted).map((item) => ({
    name: item.name, brand: item.brand, category: item.category, quantity: item.quantity, unit: item.unit,
    package_quantity: item.package_quantity, package_unit: item.package_unit, expiry_date: item.expiry_date,
    location: item.location ?? undefined, action: item.action,
    merge_target_id: item.action === 'merge' ? item.duplicate_of : undefined,
    line_total_cents: item.line_total_cents ?? null,
    // "Paid" is what the whole line cost, so its quantity is the line's unless the list said otherwise.
    price_quantity: item.line_total_cents ? (item.price_quantity ?? item.quantity ?? 1) : null,
    // A price is "receipt" only when it came off the receipt unchanged; anything typed or changed is "typed".
    price_source: item.line_total_cents ? (item.price_source ?? 'typed') : null,
    date_source: item.expiry_date ? (item.date_source ?? 'typed') : null, date_kind: item.date_kind ?? null,
    foodkeeper_id: item.date_source === 'estimate' ? (item.foodkeeper_id ?? null) : null, barcode: item.barcode ?? null,
  }));
}
