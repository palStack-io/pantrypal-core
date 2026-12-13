import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';
import { getColors } from '../../colors';
import type { Recipe } from './types';

const api = vi.hoisted(() => ({ updateRecipeNotes: vi.fn(), scaleSaveRecipe: vi.fn(), addShoppingItem: vi.fn(), cookRecipeWithInventory: vi.fn() }));
vi.mock('../../api', async (orig) => ({ ...(await orig<typeof import('../../api')>()), ...api }));

import { RecipeDetailView } from './RecipeDetailView';
import { NOTES_SAVE_DELAY_MS } from './RecipeMethod';
import { RecipeNotFound } from './RecipeNotFound';

const biryani: Recipe = {
  id: 'r1', name: "Priya's Chicken Biryani", description: 'Sunday centerpiece.', cuisine: 'Indian', tags: ['family-favorite'],
  prep_time: 30, cook_time: 45, total_time: 75, difficulty: 'Hard', servings: 6, match_percentage: 30, times_cooked: 4,
  ingredients: [
    { quantity: 3, unit: 'cup', item: 'basmati rice' },
    { quantity: 2, unit: 'lb', item: 'chicken thighs' },
    { quantity: 1, unit: 'cup', item: 'yogurt' },
    { quantity: 2, unit: null, item: 'onions', notes: 'sliced' },
  ],
  ingredient_matches: [
    { name: 'basmati rice', status: 'partial', pantry_item_name: 'Rice (Bulk)', expiry_date: '2028-12-01T00:00:00' },
    { name: 'chicken thighs', status: 'missing' },
    { name: 'yogurt', status: 'partial', pantry_item_name: 'Greek Yogurt', expiry_date: '2026-11-29T00:00:00' },
    { name: 'onions', status: 'available', pantry_item_name: 'Onions', expiry_date: '2027-01-01T00:00:00' },
  ],
  instructions: ['Marinate the chicken.', 'Layer and cook.'],
};

const colors = getColors(true);
const page = (recipe: Recipe = biryani) => render(
  <PreferencesProvider><ThemeProvider>
    <RecipeDetailView recipe={recipe} colors={colors} onBack={() => {}} onToggleFavorite={() => {}} showSuccess={() => {}} />
  </ThemeProvider></PreferencesProvider>,
);

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }); vi.setSystemTime(new Date(2026, 11, 3, 12)); api.updateRecipeNotes.mockReset().mockResolvedValue({}); });
afterEach(() => { vi.useRealTimers(); });

describe('RecipeDetailView', () => {
  it('shows each ingredient with its own status, not a tick on every row', () => {
    page();
    expect(screen.getAllByText('Have')).toHaveLength(1);
    expect(screen.getAllByText('Check')).toHaveLength(2);
    expect(screen.getAllByText('To buy', { selector: 'span' })).toHaveLength(1);
  });

  it('says an expired pantry item passed its date', () => {
    page();
    expect(screen.getByText(/Greek Yogurt passed its date/)).toBeInTheDocument();
  });

  it('shows the facts it has and never "never" beside a cooked count', () => {
    page();
    expect(screen.getByText('Hard')).toBeInTheDocument();
    expect(screen.getByText('Indian · Family favorite')).toBeInTheDocument();
    expect(screen.getByText(/Cooked 4 times/)).toBeInTheDocument();
    expect(screen.queryByText(/never/i)).toBeNull();
    expect(screen.getByRole('img', { name: /30% of this recipe/ })).toBeInTheDocument();
  });

  it('filters to what to buy', () => {
    page();
    const toBuy = screen.getAllByRole('button').find(b => b.textContent === 'To buy 1')!;
    fireEvent.click(toBuy);
    expect(toBuy).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('chicken thighs')).toBeInTheDocument();
    expect(screen.queryByText('yogurt')).toBeNull();
  });

  it('scales amounts with the servings buttons', () => {
    page();
    fireEvent.click(screen.getByRole('button', { name: 'More servings' }));
    expect(screen.getByText('3 ½ cup')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save copy' })).toBeInTheDocument();
  });

  it('saves notes a moment after typing stops', async () => {
    page();
    fireEvent.change(screen.getByLabelText('Your notes'), { target: { value: 'Less chilli' } });
    expect(api.updateRecipeNotes).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(NOTES_SAVE_DELAY_MS); });
    expect(api.updateRecipeNotes).toHaveBeenCalledWith('r1', 'Less chilli');
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
  });

  it('says when notes did not save', async () => {
    api.updateRecipeNotes.mockRejectedValueOnce(new Error('offline'));
    page();
    fireEvent.change(screen.getByLabelText('Your notes'), { target: { value: 'x' } });
    await act(async () => { vi.advanceTimersByTime(NOTES_SAVE_DELAY_MS); });
    expect(screen.getByRole('status')).toHaveTextContent(/didn't save/);
  });

  it('shows no pantry status for a recipe never matched', () => {
    page({ ...biryani, ingredient_matches: [], match_percentage: 0 });
    expect(screen.queryByText('Have')).toBeNull();
    expect(screen.queryByRole('img', { name: /of this recipe/ })).toBeNull();
  });
  it('puts the readiness in one line', () => {
    page();
    expect(screen.getByTestId('pantry-pill')).toHaveTextContent(/in your pantry · 1 to buy/);
  });

  it('says what to check when nothing is left to buy', () => {
    page({ ...biryani, ingredient_matches: biryani.ingredient_matches!.map(m => m.status === 'missing' ? { ...m, status: 'partial', pantry_item_name: 'Chicken' } : m) });
    const pill = screen.getByTestId('pantry-pill');
    expect(pill).toHaveTextContent(/to check/);
    expect(pill).not.toHaveTextContent(/to buy/);
  });

  it('lays out without a photo', () => {
    const { container } = page();
    expect(container.querySelector('.pp-rd-hero-pic')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: "Priya's Chicken Biryani" })).toBeInTheDocument();
  });

  it('shows the photo at full strength beside the words', () => {
    const { container } = page({ ...biryani, image_url: '/api/images/view/x.webp' });
    expect(container.querySelector('.pp-rd-hero-pic img')).toHaveAttribute('src', '/api/images/view/x.webp');
  });
});

describe('RecipeNotFound', () => {
  it('explains and offers the way back', () => {
    const back = vi.fn();
    render(<RecipeNotFound colors={colors} onBack={back} />);
    expect(screen.getByText("This recipe isn't here")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Back to recipes/ }));
    expect(back).toHaveBeenCalled();
  });

  it('after cooking says what came out of the pantry and fetches the recipe again', async () => {
    api.cookRecipeWithInventory.mockResolvedValue({ times_cooked: 5, deducted: [{ item_id: 1, deducted: 2, name: 'Chicken' }] });
    const showSuccess = vi.fn();
    const onChanged = vi.fn();
    render(
      <PreferencesProvider><ThemeProvider>
        <RecipeDetailView recipe={biryani} colors={colors} onBack={() => {}} onToggleFavorite={() => {}} showSuccess={showSuccess} onChanged={onChanged} />
      </ThemeProvider></PreferencesProvider>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Start cooking' })[0]);
    fireEvent.click(screen.getByRole('button', { name: /next step/i }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Done cooking' })); });
    expect(showSuccess).toHaveBeenCalledWith('Marked as cooked. Taken out of the pantry: Chicken.');
    expect(onChanged).toHaveBeenCalled();
  });
});
