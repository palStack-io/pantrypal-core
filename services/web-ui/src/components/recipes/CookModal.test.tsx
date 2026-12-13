import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';
import { getColors } from '../../colors';
import type { Recipe } from './types';
import { buildRows } from './recipeDetailModel';

const api = vi.hoisted(() => ({ cookRecipeWithInventory: vi.fn() }));
vi.mock('../../api', async (orig) => ({ ...(await orig<typeof import('../../api')>()), ...api }));

import { CookModal } from './CookModal';

const stirFry: Recipe = {
  id: 'r1', name: 'Weeknight Chicken Stir-Fry', servings: 4,
  ingredients: [
    { quantity: 1, unit: 'lb', item: 'chicken breast' },
    { quantity: 2, unit: 'tbsp', item: 'vegetable oil' },
    { quantity: 2, unit: null, item: 'carrots' },
    { quantity: 3, unit: 'tbsp', item: 'soy sauce' },
  ],
  ingredient_matches: [
    { name: 'chicken breast', status: 'available', pantry_item_name: 'Chicken Breast', expiry_date: '2026-12-20T00:00:00' },
    { name: 'vegetable oil', status: 'available', pantry_item_name: 'Vegetable Oil' },
    { name: 'carrots', status: 'available', pantry_item_name: 'Carrots' },
    { name: 'soy sauce', status: 'missing' },
  ],
  instructions: [
    'Heat oil in a wok over high heat.',
    'Sear the chicken until golden, about 4 minutes, then remove.',
    'Add carrots, stir-fry 3 minutes.',
    'Return the chicken, add soy sauce and serve.',
  ],
};

const colors = getColors(false);
const open = (recipe: Recipe = stirFry, onDone = vi.fn()) => {
  render(
    <PreferencesProvider><ThemeProvider>
      <CookModal recipe={recipe} rows={buildRows(recipe, 1)} colors={colors} onClose={() => {}} onDone={onDone} />
    </ThemeProvider></PreferencesProvider>,
  );
  return onDone;
};
const stage = () => screen.getByText((_, el) => !!el?.classList.contains('ck-text'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date(2026, 11, 8, 18, 40));
  api.cookRecipeWithInventory.mockReset().mockResolvedValue({});
});
afterEach(() => { vi.useRealTimers(); });

describe('CookModal', () => {
  it('lists every step, the current one marked, and moves with Next and Back', () => {
    open();
    const steps = document.querySelectorAll('.ck-mstep');
    expect(steps).toHaveLength(4);
    expect(steps[0]).toHaveAttribute('aria-current', 'step');
    fireEvent.click(screen.getByRole('button', { name: /next step/i }));
    expect(stage()).toHaveTextContent('Sear the chicken');
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    expect(stage()).toHaveTextContent('Heat oil');
  });

  it('jumps to a step tapped in the method list', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /Add carrots, stir-fry/ }));
    expect(stage()).toHaveTextContent('Add carrots');
  });

  it('moves with the arrow keys', () => {
    open();
    fireEvent.keyDown(stage(), { key: 'ArrowRight' });
    expect(stage()).toHaveTextContent('Sear the chicken');
    fireEvent.keyDown(stage(), { key: 'ArrowLeft' });
    expect(stage()).toHaveTextContent('Heat oil');
  });

  it('still moves with the keys when focus has fallen back to the page', () => {
    open();
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(stage()).toHaveTextContent('Add carrots');
  });

  it('turns a time in the step into a timer that keeps running in the top bar', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /next step/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Start a timer for about 4 minutes' }));
    act(() => { vi.advanceTimersByTime(48_000); });
    const bar = screen.getByRole('timer');
    expect(bar).toHaveTextContent('Sear 3:12');
    fireEvent.click(screen.getByRole('button', { name: /next step/i }));
    expect(screen.getByRole('timer')).toHaveTextContent('Sear');
    act(() => { vi.advanceTimersByTime(200_000); });
    expect(screen.getByRole('timer')).toHaveTextContent('Sear done');
    fireEvent.click(within(screen.getByRole('timer')).getByRole('button', { name: 'Dismiss the Sear timer' }));
    expect(screen.queryByRole('timer')).toBeNull();
  });

  it('timers keep counting under reduced motion (no animation, numbers still change)', () => {
    localStorage.setItem('pp_a11y', JSON.stringify({ reduceMotion: true }));
    try {
      open();
      fireEvent.click(screen.getByRole('button', { name: /next step/i }));
      fireEvent.click(screen.getByRole('button', { name: 'Start a timer for about 4 minutes' }));
      act(() => { vi.advanceTimersByTime(48_000); });
      expect(screen.getByRole('timer')).toHaveTextContent('Sear 3:12');
      act(() => { vi.advanceTimersByTime(60_000); });
      expect(screen.getByRole('timer')).toHaveTextContent('Sear 2:12');
    } finally {
      localStorage.removeItem('pp_a11y');
    }
  });

  it('says when it will be ready from the times ahead', () => {
    open();
    // 4 untimed... step 1 untimed (1 min) + 4 min + 3 min + last untimed (1 min) = 9 min from 6:40 PM
    expect(screen.getAllByText('Ready around')[0].parentElement).toHaveTextContent(/6:49/);
  });

  it('shows what a step uses and crosses it off once the step is done', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /next step/i }));
    const uses = screen.getByRole('list', { name: 'Uses' });
    expect(uses).toHaveTextContent('1 lb chicken breast');
    fireEvent.click(screen.getByRole('button', { name: /next step/i }));
    const crossed = [...document.querySelectorAll('.ck-side .ck-chip.is-used')].map(n => n.textContent);
    expect(crossed).toContain('1 lb chicken breast');
  });

  it('ends with one Done cooking button and takes the pantry items out by default', async () => {
    const onDone = open();
    fireEvent.click(screen.getByRole('button', { name: /Return the chicken/ }));
    expect(screen.queryByRole('button', { name: /next step/i })).toBeNull();
    const box = screen.getByRole('checkbox', { name: /Take what I used out of the pantry/ });
    expect(box).toBeChecked();
    expect(screen.getByText('Chicken Breast, Vegetable Oil, and Carrots')).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Done cooking' })); });
    expect(api.cookRecipeWithInventory).toHaveBeenCalledWith('r1', true, undefined);
    expect(onDone).toHaveBeenCalled();
  });

  it('passes on the names of what came out of the pantry', async () => {
    api.cookRecipeWithInventory.mockResolvedValue({ times_cooked: 1, deducted: [{ item_id: 1, deducted: 1, name: 'Chicken Breast' }, { item_id: 2, deducted: 1, name: null }] });
    const onDone = open();
    fireEvent.click(screen.getByRole('button', { name: /Return the chicken/ }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Done cooking' })); });
    expect(onDone).toHaveBeenCalledWith(undefined, ['Chicken Breast']);
  });

  it('records the meal without touching the pantry when the box is cleared', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: /Return the chicken/ }));
    fireEvent.click(screen.getByRole('checkbox'));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Done cooking' })); });
    expect(api.cookRecipeWithInventory).toHaveBeenCalledWith('r1', false, undefined);
  });

  it('offers no pantry box when nothing in the recipe is in the pantry', () => {
    open({ ...stirFry, ingredient_matches: stirFry.ingredient_matches!.map(m => ({ ...m, status: 'missing' as const, pantry_item_name: null })) });
    fireEvent.click(screen.getByRole('button', { name: /Return the chicken/ }));
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('sends the servings cooked, and says what the pantry could not take', async () => {
    api.cookRecipeWithInventory.mockResolvedValue({ times_cooked: 1, deducted: [{ item_id: 1, deducted: 2, name: 'Carrots' }], failed: 1 });
    const onDone = vi.fn();
    render(
      <PreferencesProvider><ThemeProvider>
        <CookModal recipe={stirFry} rows={buildRows(stirFry, 2)} colors={colors} servings={8} onClose={() => {}} onDone={onDone} />
      </ThemeProvider></PreferencesProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Return the chicken/ }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Done cooking' })); });
    expect(api.cookRecipeWithInventory).toHaveBeenCalledWith('r1', true, 8);
    expect(onDone).toHaveBeenCalledWith("Some items couldn't be taken out of the pantry.", ['Carrots']);
  });

  it('says nothing came out when every item failed', async () => {
    api.cookRecipeWithInventory.mockResolvedValue({ times_cooked: 1, deducted: [], failed: 2 });
    const onDone = open();
    fireEvent.click(screen.getByRole('button', { name: /Return the chicken/ }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Done cooking' })); });
    expect(onDone).toHaveBeenCalledWith('Nothing could be taken out of the pantry.', []);
  });

  it('offers no pantry box for a recipe with no ingredients, and says it has no steps', () => {
    const bare: Recipe = { id: 'r2', name: 'Toast', ingredients: [], instructions: [] };
    render(
      <PreferencesProvider><ThemeProvider>
        <CookModal recipe={bare} rows={buildRows(bare, 1)} colors={colors} onClose={() => {}} onDone={vi.fn()} />
      </ThemeProvider></PreferencesProvider>,
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText('This recipe has no steps yet.')).toBeInTheDocument();
    expect(screen.queryByText(/of 0/)).toBeNull();
  });

  it('says so in the screen, not an alert, when saving fails', async () => {
    api.cookRecipeWithInventory.mockRejectedValue(new Error('down'));
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    open();
    fireEvent.click(screen.getByRole('button', { name: /Return the chicken/ }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Done cooking' })); });
    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't record that");
    expect(alert).not.toHaveBeenCalled();
  });
});
