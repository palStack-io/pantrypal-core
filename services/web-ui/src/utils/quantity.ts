/**
 * Recipe quantities are stored as a plain float (the backend's `IngredientIn.quantity`
 * is `Optional[float]`, and the matcher/scaler both do arithmetic on it), but cooks
 * write them as fractions — "¾ cup", "1 1/2 tsp". These two functions are the
 * boundary: parse on the way in, format on the way out.
 */

const VULGAR_FRACTIONS: Record<string, number> = {
  '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75,
  '⅕': 0.2, '⅖': 0.4, '⅗': 0.6, '⅘': 0.8,
  '⅙': 1 / 6, '⅚': 5 / 6, '⅐': 1 / 7, '⅛': 0.125, '⅜': 0.375,
  '⅝': 0.625, '⅞': 0.875, '⅑': 1 / 9, '⅒': 0.1,
};

/**
 * Parse a user-typed quantity into a number.
 * Accepts "0.75", "3/4", "1 1/2", "¾", "1¾", "1 ¾". Returns null for empty or
 * unparseable input so the caller can send `null` rather than a silent 0.
 */
export function parseQuantity(input: string | number | null | undefined): number | null {
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  if (input == null) return null;

  // Normalise: strip commas used as thousands separators, collapse whitespace.
  let text = String(input).replace(/,/g, '').trim();
  if (!text) return null;

  // Pull off a trailing vulgar fraction ("1¾" or "1 ¾") and add it to the rest.
  let vulgar = 0;
  text = text.replace(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅐⅛⅜⅝⅞⅑⅒]/g, (ch) => {
    vulgar += VULGAR_FRACTIONS[ch];
    return ' ';
  });
  text = text.trim();

  if (!text) return vulgar || null;

  // "1 1/2" — a whole number followed by a simple fraction.
  const mixed = text.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const den = Number(mixed[3]);
    if (den === 0) return null;
    return Number(mixed[1]) + Number(mixed[2]) / den + vulgar;
  }

  // "3/4"
  const simple = text.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (simple) {
    const den = Number(simple[2]);
    if (den === 0) return null;
    return Number(simple[1]) / den + vulgar;
  }

  // "0.75" / ".5" / "2"
  const decimal = text.match(/^\d*\.?\d+$/);
  if (decimal) return Number(text) + vulgar;

  return null;
}

const DISPLAY_FRACTIONS: [number, string][] = [
  [0.125, '⅛'], [0.25, '¼'], [1 / 3, '⅓'], [0.375, '⅜'], [0.5, '½'],
  [0.625, '⅝'], [2 / 3, '⅔'], [0.75, '¾'], [0.875, '⅞'],
];

/** Render a stored float back as a cook-readable quantity ("0.75" → "¾"). */
export function formatQuantity(qty: number | null | undefined): string {
  if (qty == null || !Number.isFinite(qty)) return '';
  const whole = Math.floor(qty);
  const rem = qty - whole;
  const frac = DISPLAY_FRACTIONS.find(([v]) => Math.abs(rem - v) < 0.02)?.[1];
  if (frac) return whole > 0 ? `${whole} ${frac}` : frac;
  if (qty % 1 === 0) return String(qty);
  return qty.toFixed(2).replace(/0$/, '').replace(/\.$/, '');
}
