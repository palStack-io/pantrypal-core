import { useStagger } from '../motion/useStagger';
import { useDocumentTitle } from '../utils/useDocumentTitle';
import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { RefreshCw, Search, X, Plus, AlertTriangle, ChefHat, Heart, MoreHorizontal } from 'lucide-react';
import { getColors, spacing, borderRadius } from '../colors';
import {
  getRecipes, getRecipeSuggestions, getExpiringRecipes, searchRecipes, getFavoriteRecipes,
  getRecipeIntegration, importRecipes,
  matchRecipes, toggleFavorite, getRecipe, getFeatures, type Features,
} from '../api';
import { RecipeSkeleton } from '../components/SkeletonLoader';
import EmptyState from '../components/EmptyState';
import { useToast } from '../components/Toast';
import { useTheme } from '../context/ThemeContext';
import type { User } from '../types';

import type { Recipe } from '../components/recipes/types';
import { missingMatches, matchDisplayName, addToShoppingList } from '../components/recipes/helpers';
import { importOutcome, providerLabel } from '../utils/importOutcome';
import { RecipeCard } from '../components/recipes/RecipeCard';
import { RecipeDetailView } from '../components/recipes/RecipeDetailView';
import { RecipeNotFound } from '../components/recipes/RecipeNotFound';
import { AddRecipeFlow } from '../components/recipes/AddRecipeFlow';
import { crossfade } from '../motion/crossfade';
import ChoicePopover from '../components/ChoicePopover';

// One icon per empty reason, so the four states are distinguishable at a glance.
const EMPTY_ICON: Record<string, typeof Search> = {
  expiring: AlertTriangle,
  canMake: ChefHat,
  favorites: Heart,
};

interface RecipesPageProps {
  currentUser?: User | null;
}

export function RecipesPage({ currentUser }: RecipesPageProps) {
  const { isDark, highContrast } = useTheme();
  useDocumentTitle("Recipes");
  const colors = getColors(isDark, highContrast);
  const isAdmin = currentUser?.is_admin;
  const navigate = useNavigate();

  // *** A RECIPE IS A PLACE, SO IT HAS A URL. ***
  // This used to be `view: 'list' | 'detail'` -- a state variable. A recipe
  // could not be linked, bookmarked or shared, refreshing threw you back to
  // the list, and the browser Back button left the Recipes page entirely
  // instead of returning to it. For a product whose whole pitch is "cook what
  // you have", the recipe was the one thing with no address.
  const { recipeId } = useParams<{ recipeId: string }>();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  // 'list': the list's copy is showing; 'full': the recipe's own fetch landed; 'missing': not in this pantry (404).
  const [detailState, setDetailState] = useState<'list' | 'full' | 'missing' | 'failed'>('list');
  const [detailTry, setDetailTry] = useState(0);
  const selectedRef = useRef<Recipe | null>(null);
  selectedRef.current = selectedRecipe && String(selectedRecipe.id) === recipeId ? selectedRecipe : null;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [integrationProviders, setIntegrationProviders] = useState<string[]>([]);
  const hasIntegration = integrationProviders.length > 0;
  const [searchQuery, setSearchQuery] = useState('');
  const toast = useToast();
  // 'expiring' is the tab we WANT people to land on -- it is the product's
  // whole pitch. But it was measured empty for all four demo personas, paid and
  // free, so every visitor's first sight of the flagship feature was a void.
  // `pickedInitialTab` lets the counts choose once, then gets out of the way.
  const [filterMode, setFilterMode] = useState('expiring');
  const [pickedInitialTab, setPickedInitialTab] = useState(false);
  const [importing, setImporting] = useState(false);
  const [matching, setMatching] = useState(false);
  const [filterCounts, setFilterCounts] = useState({ expiring: 0, canMake: 0, all: 0, favorites: 0 });
  const [features, setFeatures] = useState<Features | null>(null);
  const [showAddRecipe, setShowAddRecipe] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const stagger = useStagger(recipes.length > 0);

  useEffect(() => {
    loadIntegration();
    loadRecipes();
    loadFilterCounts();
    getFeatures().then(setFeatures).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadRecipes();
    loadFilterCounts();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterMode]);

  const loadIntegration = async () => {
    try {
      // Core keeps one recipe app connection for the household (Settings, Recipe integrations).
      const integration = await getRecipeIntegration();
      setIntegrationProviders(integration?.is_active && integration.provider ? [integration.provider] : []);
    } catch { /* none connected: recipes load anyway */ }
  };

  const loadFilterCounts = async () => {
    try {
      const [expiring, suggestions, all, favorites] = await Promise.all([getExpiringRecipes(50), getRecipeSuggestions(50, 50), getRecipes(500, 0), getFavoriteRecipes()]);
      const counts = {
        expiring: expiring.count || expiring.recipes?.length || 0,
        canMake: suggestions.count || suggestions.recipes?.length || 0,
        all: all.total || all.recipes?.length || 0,
        favorites: favorites.count || favorites.recipes?.length || 0,
      };
      setFilterCounts(counts);

      // Land on the first tab that has something in it. Only ever once, and
      // only while still on the default -- if someone has already chosen a tab,
      // a late-arriving count must not yank them out of it.
      setPickedInitialTab(prev => {
        if (prev) return prev;
        if (counts.expiring === 0) {
          const fallback = counts.canMake > 0 ? 'canMake' : counts.all > 0 ? 'all' : null;
          if (fallback) setFilterMode(m => (m === 'expiring' ? fallback : m));
        }
        return true;
      });
    } catch (err) { console.error('Failed to load filter counts:', err); }
  };

  const loadRecipes = async () => {
    setLoading(true); setError(null);
    try {
      let data;
      switch (filterMode) {
        case 'canMake': data = await getRecipeSuggestions(50, 50); setRecipes(data.recipes || []); break;
        case 'expiring': data = await getExpiringRecipes(50); setRecipes(data.recipes || []); break;
        case 'favorites': data = await getFavoriteRecipes(); setRecipes(data.recipes || []); break;
        case 'search':
          data = searchQuery ? await searchRecipes(searchQuery, 50) : await getRecipes(50, 0);
          setRecipes(data.recipes || []); break;
        default: data = await getRecipes(100, 0); setRecipes(data.recipes || []);
      }
    } catch (err) {
      setError((err as any)?.response?.data?.detail || (err as Error).message);
    } finally { setLoading(false); }
  };

  // Every ramp ends the same way now — one saved recipe, one refresh.
  const handleRecipeSaved = async () => {
    setShowAddRecipe(false);
    await loadRecipes(); await loadFilterCounts();
    showSuccess("Saved to your recipes.");
  };

  const handleImport = async () => {
    setImporting(true); setError(null);
    try {
      const outcome = importOutcome(await importRecipes(500));
      await loadRecipes(); await loadFilterCounts();
      if ('failed' in outcome) setError(`${outcome.count} imported, but ${outcome.failed} didn't make it. Try again, or check the connection in Settings, Recipe integrations.`);
      else showSuccess(((outcome.count) === 1 ? `Imported ${outcome.count} recipe.` : `Imported ${outcome.count} recipes.`));
    } catch (err) { setError((err as any)?.response?.data?.detail || (err as Error).message); }
    finally { setImporting(false); }
  };

  const handleMatch = async () => {
    setMatching(true); setError(null);
    try {
      const result = await matchRecipes(7) as { total_recipes?: number; recipes_with_matches?: number };
      await loadRecipes(); await loadFilterCounts();
      if (!result?.total_recipes) {
        showSuccess("No recipes to match yet. Add a recipe first.");
      } else if (!result.recipes_with_matches) {
        showSuccess("Pantry checked. None of your recipes use what's in it now.");
      } else {
        const n = result.recipes_with_matches;
        showSuccess(((n) === 1 ? `Matched ${n} recipe to your pantry.` : `Matched ${n} recipes to your pantry.`));
      }
    }
    catch (err) { setError((err as any)?.response?.data?.detail || (err as Error).message); }
    finally { setMatching(false); }
  };

  const handleToggleFavorite = async (recipeId: string | number, e: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try { await toggleFavorite(recipeId); }
    catch (err) { toast.error("That didn't save. Try again."); throw err; }   // the recipe page puts its heart back
    loadRecipes(); loadFilterCounts();
  };

  const handleSearch = () => {
    if (!searchQuery.trim()) return;
    if (filterMode === 'search') {
      loadRecipes(); // filterMode unchanged — must trigger manually
    } else {
      setFilterMode('search'); // triggers the useEffect
    }
  };

  // Navigate; the effect below does the loading. Seeding selectedRecipe from
  // the card we already have means the detail view paints immediately with
  // the list's copy and fills in the rest when the fetch lands.
  const handleRecipeClick = (recipe: Recipe) => {
    setSelectedRecipe(recipe);
    navigate(`/recipes/${recipe.id}`);
  };

  useEffect(() => {
    if (!recipeId) { setSelectedRecipe(null); setDetailState('list'); return; }
    let cancelled = false;
    setDetailState('list');
    getRecipe(recipeId)
      .then(full => { if (!cancelled) { setSelectedRecipe(full); setDetailState('full'); } })
      .catch((err) => {
        // A 404 is a recipe that was deleted (or never existed): say so, instead of the skeleton forever (2026-12-03).
        // Anything else keeps whatever the list gave us.
        if (cancelled) return;
        if ((err as { response?: { status?: number } })?.response?.status === 404) setDetailState('missing');
        else setDetailState(s => (s === 'list' && selectedRef.current ? s : 'failed'));   // the list's copy stays if there is one
      });
    return () => { cancelled = true; };
  }, [recipeId, detailTry]);

  // After cooking: the same recipe, fetched again, so "Have" and the ring follow what is left in the pantry.
  const routeRef = useRef(recipeId);
  routeRef.current = recipeId;
  const refreshDetail = () => {
    const asked = recipeId;
    if (!asked) return;
    // Only if the person is still on this recipe when the answer lands.
    getRecipe(asked).then(full => { if (routeRef.current === asked) setSelectedRecipe(full); }).catch(() => { /* the page keeps what it shows */ });
    loadRecipes(); loadFilterCounts();
  };

  const handleAddMissingToShoppingList = async (recipe: Recipe, e: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const missingIngredients = missingMatches(recipe);
    if (missingIngredients.length === 0) return;
    try {
      const added = (await addToShoppingList(missingIngredients.map(ing => ({ name: matchDisplayName(ing), quantity: 1, category: 'Recipe Ingredients' })))).length; // i18n-ignore: stored shopping category (data)
      showSuccess(added === 0 ? "They're already on your shopping list." : added === 1 ? `Added ${added} item to your shopping list.` : `Added ${added} items to your shopping list.`);
    } catch (err) { toast.error((err as Error).message); }
  };

  // The app toast (announced to screen readers); this page used to draw its own fixed banner.
  const showSuccess = (message: string) => { toast.success(message); };


  if (recipeId) {
    // Deep-linked straight to a recipe: nothing to show until the fetch lands.
    if (detailState === 'missing') return <RecipeNotFound colors={colors} onBack={() => navigate('/recipes')} />;
    if (!selectedRecipe || String(selectedRecipe.id) !== recipeId) {
      if (detailState === 'failed') return (
        <div role="alert" style={{ padding: spacing.xl, color: colors.textPrimary }}>
          <p style={{ margin: `0 0 ${spacing.md}` }}>We couldn't load this recipe. Check your connection and try again.</p>
          <button type="button" onClick={() => { setDetailState('list'); setDetailTry(n => n + 1); }} style={{ minHeight: 44, padding: '0 18px', borderRadius: borderRadius.md, border: `1px solid ${colors.border}`, background: colors.card, color: colors.textPrimary, font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>Try again</button>
        </div>
      );
      return <div style={{ padding: spacing.xl }}><RecipeSkeleton count={1} /></div>;
    }
    // Keyed on the fetch landing: the view keeps its own state (notes, favourite), seeded from the full recipe.
    return <RecipeDetailView key={`${recipeId}-${detailState}`} recipe={selectedRecipe} colors={colors} onBack={() => navigate('/recipes')} onToggleFavorite={handleToggleFavorite} showSuccess={showSuccess} onChanged={refreshDetail} />;
  }

  const filterTabs = [{ id: 'expiring', label: "Uses what's expiring", count: filterCounts.expiring, icon: '' }, { id: 'canMake', label: "Can make now", count: filterCounts.canMake, icon: '' }, { id: 'all', label: "All recipes", count: filterCounts.all, icon: '' }, { id: 'favorites', label: "Favorites", count: filterCounts.favorites, icon: '' }];

  return (
    <div style={{ padding: spacing.xl }}>

      <div style={{ marginBottom: spacing.xl }}>
        <h1 style={{ margin: 0, fontSize: '28px', fontWeight: 'bold', color: colors.textPrimary }}>Recipes</h1>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.lg, gap: spacing.md, flexWrap: 'wrap' }}>
        <div style={{ flex: '1', maxWidth: '400px', minWidth: '200px', height: '44px', background: colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.md, padding: '0 12px', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Search size={16} color={colors.textSecondary} />
          <input aria-label="Search recipes" placeholder="Search recipes..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSearch()} style={{ flex: 1, border: 'none', background: 'none', fontSize: '14px', outline: 'none', fontFamily: 'inherit', color: colors.textPrimary }} />
        </div>
        {/* One filled button (New recipe), and the rarer actions (match again, sync from a recipe app, recipe app
            settings) behind More. */}
        <div style={{ display: 'flex', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setMoreOpen(true)} aria-label="More" title="More" aria-haspopup="dialog"
            style={{ width: '44px', height: '44px', borderRadius: borderRadius.md, background: colors.card, border: `1px solid ${colors.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: colors.textSecondary }}>
            {matching || importing ? <RefreshCw size={16} style={{ animation: 'spin 1s linear infinite' }} aria-hidden="true" /> : <MoreHorizontal size={18} aria-hidden="true" />}
          </button>
          {/* One door — the source picker lives inside the flow, not in a menu here. */}
          <button onClick={() => setShowAddRecipe(true)} style={{ padding: `0 ${spacing.md}`, borderRadius: borderRadius.md, background: colors.primary, border: 'none', display: 'flex', alignItems: 'center', gap: spacing.xs, cursor: 'pointer', color: colors.onPrimary, fontSize: '14px', fontWeight: 600, minHeight: '44px', fontFamily: 'inherit' }}>
            <Plus size={16} aria-hidden="true" /> New recipe
          </button>
        </div>
      </div>

      {moreOpen && (
        <ChoicePopover
          colors={colors}
          title="More"
          onDismiss={() => setMoreOpen(false)}
          options={[
            { label: "Match with my pantry again", onSelect: () => { setMoreOpen(false); handleMatch(); } },
            ...(hasIntegration ? [{ label: providerLabel(integrationProviders) ? `${"Sync from"} ${providerLabel(integrationProviders)}` : "Import from your recipe app", onSelect: () => { setMoreOpen(false); handleImport(); } }] : []),
            ...(isAdmin ? [{ label: "Recipe app settings", onSelect: () => { setMoreOpen(false); navigate('/settings?tab=integrations'); } }] : []),
          ]}
        />
      )}

      {/* Hidden with no recipes at all (2026-11-16): four "(0)" tabs above the empty state were noise. */}
      {/* The neutral segmented control (Meal Plan, Community): a second filled orange block competed with New recipe. */}
      {filterCounts.all > 0 && <div role="group" aria-label="Show" style={{ display: 'inline-flex', flexWrap: 'wrap', gap: '2px', padding: '3px', borderRadius: borderRadius.lg, border: `1px solid ${colors.borderDark}`, background: colors.card, marginBottom: spacing.lg }}>
        {filterTabs.map((tab) => (
          <button key={tab.id} type="button" aria-pressed={filterMode === tab.id} onClick={() => crossfade(() => setFilterMode(tab.id))}
            style={{ minHeight: '40px', padding: '0 14px', border: 0, borderRadius: borderRadius.md, cursor: 'pointer', font: 'inherit', fontSize: '14px', fontWeight: 600,
              background: filterMode === tab.id ? colors.cardHover : 'transparent', color: filterMode === tab.id ? colors.textPrimary : colors.textSecondary,
              boxShadow: filterMode === tab.id ? `inset 0 0 0 1px ${colors.borderDark}` : 'none', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            {tab.label}<span style={{ fontVariantNumeric: 'tabular-nums', color: colors.textSecondary, fontWeight: 500 }}>{tab.count}</span>
          </button>
        ))}
      </div>}

      {error && (
        <div role="alert" style={{ padding: spacing.md, background: colors.card, border: `1px solid ${colors.danger}`, borderRadius: borderRadius.md, color: colors.expiredText, fontSize: '14px', marginBottom: spacing.lg, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{error}</span>
          <button onClick={() => setError(null)} aria-label="Dismiss" style={{ background: 'none', border: 'none', color: colors.expiredText, cursor: 'pointer', padding: spacing.xs, minWidth: 44, minHeight: 44 }}><X size={16} aria-hidden="true" /></button>
        </div>
      )}

      {loading && <RecipeSkeleton count={4} />}

      {!loading && !error && recipes.length === 0 && (
        <div style={{ background: colors.card, border: `1px solid ${colors.border}`, borderRadius: borderRadius.lg }}>
          <EmptyState
            icon={filterCounts.all === 0 ? undefined : EMPTY_ICON[filterMode] ?? Search}
            illustration={filterCounts.all === 0 ? 'book' : undefined}
            title={
              filterCounts.all === 0
                ? "No recipes yet"
                : filterMode === 'expiring' ? "Nothing expiring needs a recipe"
                : filterMode === 'canMake' ? "Nothing you can cook right now"
                : filterMode === 'favorites' ? "No favorites yet"
                : "No recipes match that search"
            }
            body={
              filterCounts.all === 0
                ? (hasIntegration
                    ? "Type one in, add one from a recipe page's link, or bring yours in from your recipe app."
                    : "Type one in, or add one from a recipe page's link. Already keep recipes in Mealie or Tandoor? Connect it in Settings, Recipe integrations.")
                : filterMode === 'expiring' ? "None of your expiring items match a saved recipe yet. Add one that uses them."
                : filterMode === 'canMake' ? "Every saved recipe is missing at least one ingredient. Check the shopping list."
                : filterMode === 'favorites' ? "Tap the heart on any recipe to keep it here."
                : undefined
            }
            action={(filterMode === 'all' || filterCounts.all === 0) && (
              <div style={{ display: 'flex', gap: spacing.sm, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button onClick={() => setShowAddRecipe(true)} style={{ padding: `${spacing.sm} ${spacing.lg}`, borderRadius: borderRadius.md, background: colors.primary, color: colors.onPrimary, fontWeight: '600', fontSize: '14px', cursor: 'pointer', border: 'none', display: 'flex', alignItems: 'center', gap: '6px', fontFamily: 'inherit', minHeight: '44px' }}><Plus size={15} /> Add a recipe</button>
                {hasIntegration && <button onClick={handleImport} disabled={importing} style={{ padding: `${spacing.sm} ${spacing.lg}`, borderRadius: borderRadius.md, background: colors.card, border: `1px solid ${colors.border}`, color: colors.textPrimary, fontWeight: '600', fontSize: '14px', cursor: importing ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', gap: '6px', fontFamily: 'inherit' }}><RefreshCw size={15} /> {importing ? "Importing…" : "Import from your recipe app"}</button>}
              </div>
            )}
          />
        </div>
      )}

      {!loading && recipes.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: spacing.lg }}>
          {recipes.map((recipe, i) => <RecipeCard key={recipe.id} style={stagger(i)} recipe={recipe} colors={colors} onToggleFavorite={(id, e) => handleToggleFavorite(id, e).catch(() => { /* said in a toast */ })} onClick={() => handleRecipeClick(recipe)} onAddMissingToShoppingList={handleAddMissingToShoppingList} />)}
        </div>
      )}

      {showAddRecipe && (
        <AddRecipeFlow
          colors={colors}
          features={features}
          onClose={() => setShowAddRecipe(false)}
          onSaved={handleRecipeSaved}
        />
      )}
    </div>
  );
}

export default RecipesPage;
