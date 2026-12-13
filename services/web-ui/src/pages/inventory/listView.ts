/**
 * Inventory list view on a phone (polish 2026-11-30). Four columns did not fit 390px: a global table min-width kept
 * the quantity column off screen. On a phone the row is name, date and the More button; place, kind and quantity sit
 * under the name, as on the cards, and the quantity changes in the edit sheet (More > Edit).
 */
export const TABLE_FIELDS = ['name', 'location', 'category', 'expiry', 'quantity', 'actions'] as const;
export type TableField = (typeof TABLE_FIELDS)[number];

const PHONE_HIDDEN: readonly TableField[] = ['location', 'category', 'quantity'];

export function listFields(phone: boolean): TableField[] {
  return phone ? TABLE_FIELDS.filter((f) => !PHONE_HIDDEN.includes(f)) : [...TABLE_FIELDS];
}

export function phoneMeta(item: { location?: string | null; category?: string | null; quantity?: number | null }): string {
  const parts = [item.location, item.category].filter(Boolean) as string[];
  if (item.quantity != null) parts.push(`×${item.quantity}`); // i18n-ignore: a multiplication sign and a number, not copy
  return parts.join(' · ');
}
