import * as format from '../../utils/format';
import { useEffect, useMemo, useState } from 'react';
import { ChefHat } from 'lucide-react';
import { getColors } from '../../colors';
import { useToast } from '../Toast';
import { CookModal } from './CookModal';
import { useTheme } from '../../context/ThemeContext';
import { scaleSaveRecipe } from '../../api';
import type { Recipe } from './types';
import { addToShoppingList } from './helpers';
import { buildRows, countRows, readiness } from './recipeDetailModel';
import { RecipeHero, FavoriteButton } from './RecipeHero';
import { RecipeIngredients } from './RecipeIngredients';
import { RecipeMethod, RecipeNotes } from './RecipeMethod';

interface RecipeDetailViewProps {
  recipe: Recipe;
  colors: ReturnType<typeof getColors>;
  onBack: () => void;
  onToggleFavorite: (id: string | number, e: React.MouseEvent) => void | Promise<void>;
  showSuccess: (msg: string) => void;
  /** Fetch this recipe again: cooking took food out, so what you have has changed. */
  onChanged?: () => void;
}

/**
 * The recipe page (redesign 2026-12-03; mockups and the pick on the design canvas "pantryPal recipe page + side
 * nav"). Top: option B's band, with the recipe's picture faded in. Body: option A's ingredient card beside the method
 * on a wide screen, above it on a phone. One readiness figure (the ring) replaces the three panels that repeated it.
 */
export function RecipeDetailView({ recipe, colors, onBack, onToggleFavorite, showSuccess, onChanged }: RecipeDetailViewProps) {
  const { isDark } = useTheme();
  const toast = useToast();
  const original = recipe.servings || 1;
  const [servings, setServings] = useState(original);
  const [savingScale, setSavingScale] = useState(false);
  const [favorite, setFavorite] = useState(!!recipe.favorite);
  const [adding, setAdding] = useState(false);
  const [cooking, setCooking] = useState(false);
  const startCooking = () => setCooking(true);

  // Opening a recipe starts at its top, not where the list was scrolled to (the app scrolls inside <main>).
  useEffect(() => { document.getElementById('main-content')?.scrollTo?.(0, 0); }, [recipe.id]);

  const scale = servings / original;
  const rows = useMemo(() => buildRows(recipe, scale), [recipe, scale]);
  const counts = countRows(rows);
  const ready = readiness(recipe, rows);

  const toggleFavorite = async (e: React.MouseEvent) => {
    setFavorite(f => !f);
    try { await onToggleFavorite(recipe.id, e); } catch { setFavorite(f => !f); }
  };

  const saveScaled = async () => {
    setSavingScale(true);
    try { await scaleSaveRecipe(recipe.id, servings); showSuccess(((servings) === 1 ? `Scaled copy (${servings} serving) saved.` : `Scaled copy (${servings} servings) saved.`)); }
    catch { toast?.error("We couldn't save the scaled copy. Try again."); }
    finally { setSavingScale(false); }
  };

  const addMissing = async () => {
    const toBuy = rows.filter(r => r.status === 'buy');
    if (!toBuy.length) return;
    setAdding(true);
    try {
      const names = toBuy.map(r => r.name.charAt(0).toUpperCase() + r.name.slice(1));
      const results = await addToShoppingList(names.map(name => ({ name, quantity: 1, category: 'Recipe Ingredients' }))); // i18n-ignore: stored shopping category (data)
      showSuccess(results.length === 0 ? "They're already on your shopping list." : results.length === 1 ? `Added ${results.length} item to your shopping list.` : `Added ${results.length} items to your shopping list.`);
    } catch (err) { toast?.error((err as Error).message); }
    finally { setAdding(false); }
  };

  return (
    <div className="pp-rd">
      <RecipeHero recipe={recipe} colors={colors} isDark={isDark} ready={ready} counts={counts} favorite={favorite}
        servings={servings} scaled={servings !== original} savingScale={savingScale}
        onBack={onBack} onToggleFavorite={toggleFavorite} onServings={setServings} onSaveScaled={saveScaled}
        onStartCooking={startCooking} />

      <div className="pp-rd-body">
        <div className="pp-rd-ings">
          <RecipeIngredients rows={rows} colors={colors} counts={counts} adding={adding} onAddToList={addMissing} />
        </div>
        <div className="pp-rd-main">
          <RecipeMethod recipe={recipe} colors={colors} />
          <RecipeNotes recipe={recipe} colors={colors} />
        </div>
      </div>

      {/* Phone: the favourite and Start cooking stay in reach at the bottom of the screen; the band's own pair hides there. */}
      <div className="pp-rd-startbar" style={{ background: colors.background, borderTop: `1px solid ${colors.border}` }}>
        <FavoriteButton favorite={favorite} colors={colors} onToggle={toggleFavorite} />
        <button type="button" onClick={startCooking} style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 52, borderRadius: 999, background: colors.primary, color: colors.onPrimary, border: 0, fontWeight: 600, fontSize: 16, cursor: 'pointer' }}>
          <ChefHat size={20} aria-hidden="true" /> Start cooking
        </button>
      </div>

      {cooking && <CookModal recipe={recipe} rows={rows} colors={colors} servings={servings} onClose={() => setCooking(false)}
        onDone={(note, taken) => {
          setCooking(false);
          const names = taken ?? [];
          const tookOut = names.length
            ? `Taken out of the pantry: ${names.length > 5 ? `${names.slice(0, 5).join(', ')} and ${names.length - 5} more` : format.list(names)}.`
            : '';
          if (note) toast?.warning(['Marked as cooked.', tookOut, note].filter(Boolean).join(' '));
          else showSuccess(['Marked as cooked.', tookOut].filter(Boolean).join(' '));
          onChanged?.();
        }} />}
    </div>
  );
}
