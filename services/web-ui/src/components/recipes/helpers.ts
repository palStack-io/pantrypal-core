import { CheckCircle2, AlertTriangle, XCircle, CircleSlash } from 'lucide-react';
import { getColors } from '../../colors';
import { addShoppingItem, getShoppingList } from '../../api';
import type { Recipe, IngredientStatus, IngredientMatch } from './types';

export const extractIngredientName = (ingredient: string | Record<string, unknown>): string => {
  if (!ingredient) return '';
  // Structured ingredients (the recipe editor, imports and the seeds) carry the food in `item`; reading only
  // `name`/`note` returned '' for them, and every row of the detail page then showed as "have" (2026-12-03).
  const str = typeof ingredient === 'string' ? ingredient : ((ingredient.name || ingredient.item || ingredient.note || '') as string);
  let cleaned = str
    .replace(/^[\d\s/.,]+\s*(t|T|tbsp|Tbsp|tsp|Tsp|cup|cups|oz|ounce|ounces|lb|lbs|pound|pounds|g|gram|grams|kg|ml|l|liter|liters|pinch|dash|can|cans|package|packages|pkg|bunch|bunches|head|heads|clove|cloves|slice|slices|piece|pieces)s?\b\.?\s*/i, '')
    .replace(/^[\d\s/.,]+\s*/i, '')
    .trim();
  cleaned = cleaned
    .replace(/\s*[(\,]\s*(chopped|diced|minced|sliced|grated|shredded|crushed|melted|softened|room temperature|to taste|optional|divided|packed|sifted|plus more|for serving|for garnish|or more|as needed|if desired|fresh|dried|frozen|canned|cooked|uncooked|raw|peeled|seeded|pitted|trimmed|cut into|about|approximately|mixed with.*|combined with.*).*$/i, '')
    .trim();
  if (cleaned.length > 0) cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  return cleaned || str;
};

export const getIngredientMatches = (recipe: Recipe): IngredientMatch[] => recipe.ingredient_matches || [];
export const matchesByStatus = (recipe: Recipe, statuses: IngredientStatus[]) =>
  getIngredientMatches(recipe).filter(m => statuses.includes((m.status || 'missing') as IngredientStatus));

export const missingMatches = (recipe: Recipe) => {
  const matches = matchesByStatus(recipe, ['missing']);
  if (matches.length > 0) return matches;
  return (recipe.missing_ingredients || []).map(ing => ({ name: extractIngredientName(ing), status: 'missing' as const }));
};

export const matchDisplayName = (match: IngredientMatch) => extractIngredientName(match.name || match.canonical_name || '');
export const statusColor = (status: IngredientStatus, colors: ReturnType<typeof getColors>) => {
  if (status === 'available') return '#16a34a';
  if (status === 'partial' || status === 'substitute') return '#d97706';
  if (status === 'ignored') return colors.textSecondary;
  return '#dc2626';
};

export const statusBg = (status: IngredientStatus, colors: ReturnType<typeof getColors>) => {
  if (status === 'available') return 'rgba(34, 197, 94, 0.12)';
  if (status === 'partial' || status === 'substitute') return 'rgba(245, 158, 11, 0.14)';
  if (status === 'ignored') return colors.background;
  return 'rgba(239, 68, 68, 0.12)';
};

export const statusLabel = (status: IngredientStatus) => (({"available": "Available", "expiring": "Expiring", "ignored": "Ignored", "missing": "Missing", "partial": "Needs check", "substitute": "Substitute"}) as Record<string, string>)[String(status)] ?? '';

export const statusIcon = (status: IngredientStatus) => {
  if (status === 'available') return CheckCircle2;
  if (status === 'partial' || status === 'substitute') return AlertTriangle;
  if (status === 'ignored') return CircleSlash;
  return XCircle;
};

/**
 * Put a recipe's missing ingredients on the shopping list: each name once, and none already waiting there. Returns what
 * was added; throws when nothing could be added because the list did not answer, so the caller never says "Added".
 */
export const addToShoppingList = async (items: { name: string; quantity: number; category: string }[]) => {
  const key = (n: string) => n.trim().replace(/\s+/g, ' ').toLowerCase();
  let waiting = new Set<string>();
  try { waiting = new Set((await getShoppingList()).filter(i => !i.checked).map(i => key(i.name))); } catch { /* add anyway */ }
  const results = [];
  let failed = 0;
  for (const item of items) {
    const cleanName = extractIngredientName(item.name);
    if (!cleanName.trim() || waiting.has(key(cleanName))) continue;
    waiting.add(key(cleanName));
    try {
      const result = await addShoppingItem({ name: cleanName, quantity: 1, category: 'Recipe Ingredients' }); // i18n-ignore: stored shopping category (data)
      results.push(result);
    } catch (err) {
      failed += 1;
      console.error('Failed to add item to shopping list:', err);
    }
  }
  if (failed && !results.length) throw new Error("We couldn't add those to your shopping list. Try again in a moment.");
  return results;
};
