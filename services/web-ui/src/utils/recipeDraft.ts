/**
 * The recipe draft — the single currency every "add a recipe" ramp deals in.
 *
 * Manual entry, URL import, AI generation and photo extraction all produce one of
 * these, and one editor consumes it. Before this module each ramp carried its own
 * field list, its own validation and its own save call; the four copies drifted.
 *
 * This file is PURE LOGIC — no React, no react-native, no network. It is mirrored
 * verbatim into `mobile/src/utils/recipeDraft.ts` so both clients agree on what a
 * draft is and when it may be saved. The backend
 * (`palstack-llm-backend/app/services/pantrypal/schemas.py: RecipeDraft`) remains
 * the source of truth; this is its client-side shadow. Keep the two in step.
 */
import { parseQuantity } from './quantity';

/**
 * Where a draft came from. Mirrors RecipeDraft.source on the backend.
 *
 * 'web_search' is real provenance, not a flavour of 'ai_generated': the generate
 * flow finds actual recipes online before it falls back to inventing one, and a
 * found recipe keeps its author, site and URL. Flattening it to 'ai_generated'
 * would credit a real cook's recipe to a model.
 */
/**
 * NOTE: 'community' was added on web only (2026-09-16). recipeDraft.ts is
 * mirrored into mobile, so the two have drifted by this one member until mobile
 * picks it up. The backend takes `source` as an unconstrained str
 * (routes/recipes.py:710), so an older client sending the old set is still
 * valid -- the drift is cosmetic, not breaking.
 */
// Core's server accepts 'manual' and 'url_import'; the other values stay so a draft shared with hosted pantryPal's
// phone and web code keeps one shape (Core never makes one).
export type DraftSource = 'manual' | 'url_import' | 'ai_generated' | 'web_search' | 'community' | 'photo';

export interface DraftIngredient {
  /** Free text as the cook typed it ("¾", "1 1/2"); parsed to a float on save. */
  quantity: string;
  unit: string;
  item: string;
  notes: string;
  /** False for things that don't scale with servings — "salt to taste", "1 bay leaf". */
  scalable: boolean;
}

export interface RecipeDraft {
  name: string;
  description: string;
  ingredients: DraftIngredient[];
  instructions: string[];
  servings: string;
  prepTime: string;
  cookTime: string;
  difficulty: string;
  cuisine: string;
  tags: string;
  source: DraftSource;
  /** Book, author or URL credit. Required to share a photo-sourced recipe. */
  attribution: string;
  /** Canonical URL, set by the URL-import ramp. */
  sourceUrl: string | null;
  /** Publication the recipe was scraped from ("BBC Good Food"). */
  siteName: string;
  /**
   * Dotted paths the extractor was unsure about — "name",
   * "ingredients.3.quantity". A plain list rather than per-field scores, because
   * the editor only needs to know what to highlight for review.
   */
  uncertainFields: string[];
}

export const DIFFICULTIES = ['Easy', 'Medium', 'Hard'] as const;

export const emptyIngredient = (): DraftIngredient => ({
  quantity: '', unit: '', item: '', notes: '', scalable: true,
});

export const emptyDraft = (source: DraftSource = 'manual'): RecipeDraft => ({
  name: '',
  description: '',
  ingredients: [emptyIngredient()],
  instructions: [''],
  servings: '4',
  prepTime: '',
  cookTime: '',
  difficulty: 'Medium',
  cuisine: '',
  tags: '',
  source,
  attribution: '',
  sourceUrl: null,
  siteName: '',
  uncertainFields: [],
});

// ── Validation ───────────────────────────────────────────────────────────────

export interface DraftErrors {
  name?: string;
  ingredients?: string;
  instructions?: string;
}

/**
 * A draft is saveable as soon as it has a name.
 *
 * Deliberately permissive: the old mobile wizard refused to advance without
 * ingredients AND steps, so a cook who wanted to jot down a half-remembered
 * recipe had nowhere to put it. Ingredients and steps are warned about, not
 * blocked — `errors` gates the save button, `warnings` only informs.
 */
export function validateDraft(draft: RecipeDraft): {
  valid: boolean;
  errors: DraftErrors;
  warnings: string[];
} {
  const errors: DraftErrors = {};
  const warnings: string[] = [];

  if (!draft.name.trim()) errors.name = "What's this recipe called?";

  if (!draft.ingredients.some(i => i.item.trim())) warnings.push("No ingredients yet.");
  if (!draft.instructions.some(s => s.trim())) warnings.push("No steps yet.");

  return { valid: Object.keys(errors).length === 0, errors, warnings };
}

/** True when `path` (e.g. "ingredients.2.quantity") was flagged for review. */
export function isUncertain(draft: RecipeDraft, path: string): boolean {
  return draft.uncertainFields.includes(path);
}

// ── Paste parsing ────────────────────────────────────────────────────────────

/**
 * Unit words we recognise at the head of an ingredient line. Values are the
 * singular form we store; the backend matcher (`recipe_matcher/units.py`)
 * canonicalises further (cup→cup, clove→count) at match time, so keeping the
 * cook-readable word here loses nothing and reads better in the editor.
 */
const UNITS: Record<string, string> = {
  tsp: 'tsp', tsps: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
  tbsp: 'tbsp', tbsps: 'tbsp', tbs: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp',
  cup: 'cup', cups: 'cup',
  oz: 'oz', ounce: 'oz', ounces: 'oz',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  g: 'g', gram: 'g', grams: 'g',
  kg: 'kg', kilogram: 'kg', kilograms: 'kg',
  ml: 'ml', milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml',
  l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l',
  pt: 'pt', pint: 'pt', pints: 'pt',
  qt: 'qt', quart: 'qt', quarts: 'qt',
  gal: 'gal', gallon: 'gal', gallons: 'gal',
  can: 'can', cans: 'can', jar: 'jar', jars: 'jar',
  package: 'package', packages: 'package', packet: 'packet', packets: 'packet',
  box: 'box', boxes: 'box', bag: 'bag', bags: 'bag',
  clove: 'clove', cloves: 'clove', head: 'head', heads: 'head',
  bunch: 'bunch', bunches: 'bunch', piece: 'piece', pieces: 'piece',
  slice: 'slice', slices: 'slice', pinch: 'pinch', pinches: 'pinch',
  dash: 'dash', dashes: 'dash', handful: 'handful', handfuls: 'handful',
  stick: 'stick', sticks: 'stick', sprig: 'sprig', sprigs: 'sprig',
};

const NUMBER_WORDS: Record<string, string> = {
  a: '1', an: '1', one: '1', two: '2', three: '3', four: '4', five: '5',
  six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12',
};

const VULGAR = '½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅐⅛⅜⅝⅞⅑⅒';

/**
 * Leading quantity: "1 1/2", "3/4", "¾", "1¾", "2.5", "2".
 * A range ("1-2 tbsp") keeps the low end — the cook can raise it.
 */
const QTY_RE = new RegExp(
  `^(\\d+\\s+\\d+\\s*/\\s*\\d+|\\d+\\s*/\\s*\\d+|\\d*\\.?\\d+\\s*[${VULGAR}]|\\d*\\.?\\d+|[${VULGAR}])`,
);

/** Ingredients don't get numbered the way steps do; strip only true bullets. */
const BULLET_RE = /^[-–—*•·]\s*/;

/**
 * Parse one pasted line into an ingredient row.
 *
 * "2 cups flour, sifted" → { quantity: '2', unit: 'cup', item: 'flour', notes: 'sifted' }
 * "Salt to taste"        → { quantity: '', unit: '', item: 'Salt to taste' }
 *
 * A line it can't read becomes an item with no quantity rather than being
 * dropped — losing a cook's line silently is worse than leaving it to fix.
 */
export function parseIngredientLine(raw: string): DraftIngredient | null {
  let text = raw.replace(BULLET_RE, '').trim();
  if (!text) return null;

  const ing = emptyIngredient();

  // "two eggs" → "2 eggs", so the numeric path below picks it up.
  const firstWord = text.split(/\s+/)[0]?.toLowerCase();
  if (firstWord && NUMBER_WORDS[firstWord] && text.split(/\s+/).length > 1) {
    text = `${NUMBER_WORDS[firstWord]} ${text.slice(firstWord.length).trim()}`;
  }

  // Range: keep the low end ("1-2 tbsp" → "1 tbsp").
  text = text.replace(/^(\d*\.?\d+)\s*[-–—]\s*\d*\.?\d+(?=\s|$)/, '$1');

  const qtyMatch = text.match(QTY_RE);
  if (qtyMatch && parseQuantity(qtyMatch[1]) !== null) {
    ing.quantity = qtyMatch[1].trim();
    text = text.slice(qtyMatch[1].length).trim();

    // Unit only counts when a quantity preceded it — "cup of tea" is an item.
    const unitMatch = text.match(/^([a-zA-Z.]+)\b\.?/);
    const unitWord = unitMatch?.[1].toLowerCase().replace(/\.$/, '');
    if (unitWord && UNITS[unitWord]) {
      ing.unit = UNITS[unitWord];
      text = text.slice(unitMatch![0].length).trim();
      text = text.replace(/^of\s+/i, '');
    }
  }

  // Trailing preparation note: "flour, sifted" / "onion (finely diced)".
  const paren = text.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  if (paren) {
    text = paren[1].trim();
    ing.notes = paren[2].trim();
  } else {
    const comma = text.indexOf(',');
    if (comma > 0) {
      ing.notes = text.slice(comma + 1).trim();
      text = text.slice(0, comma).trim();
    }
  }

  ing.item = text;
  return ing.item || ing.notes ? ing : null;
}

/**
 * Parse a pasted block into ingredient rows.
 *
 * This is the single biggest manual-add win and it needs no LLM: most recipes
 * people want to add are already on a clipboard somewhere.
 */
export function parseIngredientBlock(text: string): DraftIngredient[] {
  return text
    .split(/\r?\n/)
    .map(parseIngredientLine)
    .filter((i): i is DraftIngredient => i !== null);
}

/**
 * Parse a pasted block into steps. Strips "1." / "Step 3:" numbering so the
 * editor's own numbering doesn't double up.
 */
export function parseStepBlock(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map(l => l.replace(BULLET_RE, '').replace(/^(?:step\s*)?\d+\s*[.):]\s*/i, '').trim())
    .filter(Boolean);
}

// ── Save ─────────────────────────────────────────────────────────────────────

/** Shape accepted by POST /api/recipes (`RecipeCreate` on the gateway). */
export function draftToCreatePayload(draft: RecipeDraft): Record<string, unknown> {
  return {
    name: draft.name.trim(),
    description: draft.description.trim() || undefined,
    ingredients: draft.ingredients
      .filter(i => i.item.trim())
      .map(i => ({
        quantity: parseQuantity(i.quantity),
        unit: i.unit.trim() || null,
        item: i.item.trim(),
        notes: i.notes.trim() || null,
        scalable: i.scalable,
      })),
    instructions: draft.instructions.map(s => s.trim()).filter(Boolean),
    servings: parseInt(draft.servings, 10) || 4,
    prep_time: draft.prepTime ? parseInt(draft.prepTime, 10) : undefined,
    cook_time: draft.cookTime ? parseInt(draft.cookTime, 10) : undefined,
    difficulty: draft.difficulty,
    cuisine: draft.cuisine.trim() || undefined,
    tags: draft.tags.split(',').map(t => t.trim()).filter(Boolean),
    source: draft.source,
    source_url: draft.sourceUrl || undefined,
    author: draft.attribution.trim() || undefined,
    site_name: draft.siteName.trim() || undefined,
  };
}

/** Build a draft from whatever an import/generate/extract ramp returned. */
export function draftFromApi(
  raw: Record<string, any>,
  source: DraftSource,
): RecipeDraft {
  const base = emptyDraft(source);
  const ingredients = Array.isArray(raw.ingredients) && raw.ingredients.length
    ? raw.ingredients.map((i: any): DraftIngredient =>
        typeof i === 'string'
          ? (parseIngredientLine(i) ?? { ...emptyIngredient(), item: i })
          : {
              quantity: i.quantity != null ? String(i.quantity) : '',
              unit: i.unit ?? '',
              item: i.item ?? i.name ?? '',
              notes: i.notes ?? '',
              scalable: i.scalable !== false,
            })
    : base.ingredients;

  const instructions = Array.isArray(raw.instructions) && raw.instructions.length
    ? raw.instructions.map((s: any) => (typeof s === 'string' ? s : s?.text ?? ''))
    : base.instructions;

  return {
    ...base,
    name: raw.name ?? '',
    description: raw.description ?? '',
    ingredients,
    instructions,
    servings: raw.servings != null ? String(raw.servings) : base.servings,
    prepTime: raw.prep_time != null ? String(raw.prep_time) : '',
    cookTime: raw.cook_time != null ? String(raw.cook_time) : '',
    difficulty: raw.difficulty ?? base.difficulty,
    cuisine: raw.cuisine ?? '',
    tags: Array.isArray(raw.tags) ? raw.tags.join(', ') : (raw.tags ?? ''),
    source,
    attribution: raw.attribution ?? raw.author ?? '',
    sourceUrl: raw.source_url ?? raw.external_url ?? null,
    siteName: raw.site_name ?? '',
    uncertainFields: Array.isArray(raw.uncertain_fields) ? raw.uncertain_fields : [],
  };
}
