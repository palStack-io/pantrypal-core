import type { Recipe, IngredientMatch } from './types';
import { extractIngredientName, getIngredientMatches } from './helpers';
import { getDaysUntilExpiry } from '../../utils/dateUtils';

/**
 * What the recipe page shows for each ingredient (redesign 2026-12-03). Pure, so the rules are tested without a DOM.
 *
 * - have:    in the pantry and not past its date
 * - check:   a loose match (partial), a substitute, or a pantry item that is past its date
 * - buy:     not in the pantry
 * - ignored: a staple the matcher leaves out (water, salt)
 * - unknown: the recipe has never been matched against the pantry
 *
 * An expired pantry item is never counted as "expiring": it is its own state, shown in the row.
 */
export type RowStatus = 'have' | 'check' | 'buy' | 'ignored' | 'unknown';
export type ExpiryState = 'expired' | 'soon' | null;

export interface IngredientRow {
  key: string;
  amount: string;
  name: string;
  prep: string;
  status: RowStatus;
  pantryItem: string | null;
  expiry: ExpiryState;
  expiryDate: string | null;
  /** The amount could not be scaled (a "pinch", or marked not scalable) while servings changed. */
  unscaled: boolean;
}

export const SOON_DAYS = 3;

export function formatQty(qty: number): string {
  if (!qty && qty !== 0) return '';
  const fracs: [number, string][] = [[0.5, '½'], [0.25, '¼'], [0.75, '¾'], [1 / 3, '⅓'], [2 / 3, '⅔'], [0.125, '⅛']];
  const whole = Math.floor(qty);
  const rem = qty - whole;
  const frac = fracs.find(([v]) => Math.abs(rem - v) < 0.05)?.[1];
  if (frac) return whole > 0 ? `${whole} ${frac}` : frac;
  return qty % 1 === 0 ? String(qty) : qty.toFixed(1).replace(/\.0$/, '');
}

const norm = (s: string | null | undefined) => (s || '').trim().toLowerCase();

function findMatch(name: string, matches: IngredientMatch[], used: Set<IngredientMatch>): IngredientMatch | undefined {
  const n = norm(name);
  if (!n) return undefined;
  const free = matches.filter(m => !used.has(m));
  return free.find(m => norm(m.name) === n || norm(m.canonical_name) === n)
    ?? free.find(m => { const a = norm(m.name); return !!a && (n.includes(a) || a.includes(n)); });
}

function expiryOf(match: IngredientMatch | undefined): { expiry: ExpiryState; date: string | null } {
  if (!match?.pantry_item_name || !match.expiry_date) return { expiry: null, date: null };
  const date = match.expiry_date.slice(0, 10);
  const days = getDaysUntilExpiry(date);
  if (days === null) return { expiry: null, date: null };
  if (days < 0) return { expiry: 'expired', date };
  if (days <= SOON_DAYS) return { expiry: 'soon', date };
  return { expiry: null, date };
}

function statusOf(match: IngredientMatch | undefined, expiry: ExpiryState, anyMatches: boolean): RowStatus {
  if (!anyMatches) return 'unknown';
  const s = match?.status;
  if (!match || !s || s === 'missing') return match ? 'buy' : 'unknown';
  if (s === 'ignored') return 'ignored';
  if (s === 'partial' || s === 'substitute') return 'check';
  return expiry === 'expired' ? 'check' : 'have';
}

export function buildRows(recipe: Recipe, scale: number): IngredientRow[] {
  const matches = getIngredientMatches(recipe);
  const anyMatches = matches.length > 0;
  const used = new Set<IngredientMatch>();
  return (recipe.ingredients || []).map((ing, idx) => {
    let amount = '';
    let name = '';
    let prep = '';
    let unscaled = false;
    if (typeof ing === 'object' && ing !== null && 'item' in ing) {
      const o = ing as { quantity?: number | null; unit?: string | null; item?: string; notes?: string | null; scalable?: boolean };
      const scalable = o.scalable !== false;
      const qty = o.quantity;
      const shownQty = qty != null ? formatQty(scalable ? qty * scale : qty) : '';
      amount = [shownQty, o.unit].filter(Boolean).join(' ');
      name = o.item || '';
      prep = o.notes || '';
      unscaled = !scalable && scale !== 1;
    } else {
      name = typeof ing === 'string' ? ing : String((ing as Record<string, unknown>).note || (ing as Record<string, unknown>).name || '');
    }
    const match = findMatch(typeof ing === 'string' ? extractIngredientName(ing) : name, matches, used);
    if (match) used.add(match);
    const { expiry, date } = expiryOf(match);
    return {
      key: `${idx}-${name}`,
      amount, name, prep,
      status: statusOf(match, expiry, anyMatches),
      pantryItem: match?.pantry_item_name ?? null,
      expiry, expiryDate: date, unscaled,
    };
  });
}

export function countRows(rows: IngredientRow[]) {
  const c = { have: 0, check: 0, buy: 0, ignored: 0, unknown: 0 };
  for (const r of rows) c[r.status] += 1;
  return c;
}

/** The figure in the ring: the server's weighted match, or null when the recipe has never been matched. */
export function readiness(recipe: Recipe, rows: IngredientRow[]): number | null {
  if (!rows.some(r => r.status !== 'unknown')) return null;
  return Math.max(0, Math.min(100, Math.round(recipe.match_percentage || 0)));
}

/** "Cooked 4 times" only when it is true; "last made" only when there is a date. Never "never" beside a count. */
export function cookedFacts(recipe: Recipe): { times: number; lastMade: string | null } {
  return { times: recipe.times_cooked || 0, lastMade: recipe.last_cooked || null };   // the server calls it last_cooked
}
