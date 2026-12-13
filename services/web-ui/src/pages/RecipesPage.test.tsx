import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { PreferencesProvider } from '../preferences/PreferencesContext';
import { ToastProvider } from '../components/Toast';

const api = vi.hoisted(() => ({
  getRecipes: vi.fn(), getRecipeSuggestions: vi.fn(), getExpiringRecipes: vi.fn(), searchRecipes: vi.fn(),
  getFavoriteRecipes: vi.fn(), getRecipeIntegration: vi.fn(), importRecipes: vi.fn(), matchRecipes: vi.fn(),
  toggleFavorite: vi.fn(), getRecipe: vi.fn(), getFeatures: vi.fn(),
}));
vi.mock('../api', async (orig) => ({ ...(await orig<typeof import('../api')>()), ...api }));

import { RecipesPage } from './RecipesPage';

const soup = { id: 'r1', name: 'Tomato soup', ingredients: [{ item: 'tomatoes', quantity: 4 }], instructions: ['Simmer.'], servings: 2, match_percentage: 50 };

const show = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <PreferencesProvider><ThemeProvider><ToastProvider>
      <Routes>
        <Route path="/recipes" element={<RecipesPage />} />
        <Route path="/recipes/:recipeId" element={<RecipesPage />} />
      </Routes>
    </ToastProvider></ThemeProvider></PreferencesProvider>
  </MemoryRouter>,
);

beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset());
  const list = { recipes: [soup], count: 1, total: 1 };
  api.getRecipes.mockResolvedValue(list);
  api.getRecipeSuggestions.mockResolvedValue(list);
  api.getExpiringRecipes.mockResolvedValue(list);
  api.getFavoriteRecipes.mockResolvedValue({ recipes: [], count: 0 });
  api.getRecipeIntegration.mockRejectedValue(new Error('none'));
  api.getFeatures.mockResolvedValue({ recipe_management: true, url_import: false, ai_recipes: false, quota_mode: 'blocked' });
});

describe('RecipesPage (Core)', () => {
  it('Recipes page has no Community tab', async () => {
    show('/recipes');
    expect(await screen.findByText('Tomato soup')).toBeInTheDocument();
    expect(screen.queryByText(/community/i)).toBeNull();
    expect(screen.getByRole('button', { name: /New recipe/ })).toBeInTheDocument();
  });

  it('an unknown recipe id shows RecipeNotFound', async () => {
    api.getRecipe.mockRejectedValue({ response: { status: 404 } });
    show('/recipes/nope');
    expect(await screen.findByRole('heading', { name: "This recipe isn't here" })).toBeInTheDocument();
    expect(screen.queryByText('Tomato soup')).toBeNull();
  });

  // The page read `is_active`, which the server never sends, so a connected Mealie or Tandoor never counted.
  it('an empty page with a recipe app connected offers to bring recipes in from it', async () => {
    const none = { recipes: [], count: 0, total: 0 };
    api.getRecipes.mockResolvedValue(none); api.getRecipeSuggestions.mockResolvedValue(none); api.getExpiringRecipes.mockResolvedValue(none);
    api.getRecipeIntegration.mockResolvedValue({ configured: true, provider: 'mealie', server_url: 'https://mealie.example.com', enabled: true });
    show('/recipes');
    expect(await screen.findByText(/bring yours in from your recipe app/)).toBeInTheDocument();
  });

  it('an empty page with no recipe app says how to add one, including from a link', async () => {
    const none = { recipes: [], count: 0, total: 0 };
    api.getRecipeIntegration.mockResolvedValue({ configured: false, integrations: [] });   // what the server sends
    api.getRecipes.mockResolvedValue(none); api.getRecipeSuggestions.mockResolvedValue(none); api.getExpiringRecipes.mockResolvedValue(none);
    show('/recipes');
    expect(await screen.findByText(/Type one in, or add one from a recipe page's link/)).toBeInTheDocument();
  });
});
