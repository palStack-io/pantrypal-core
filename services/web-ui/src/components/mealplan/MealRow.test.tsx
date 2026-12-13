import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';
import { DRAG_TYPE, encodeDrag } from '../../utils/mealplan';
import type { MealPlanEntry } from '../../mealplanApi';
import { MealRow } from './MealRow';

const meal = (over: Partial<MealPlanEntry> = {}): MealPlanEntry => ({
  id: 'a', plan_date: '2026-10-14', slot: 'dinner', recipe_id: null, title: 'Chili', servings: 4, notes: null, source: 'manual',
  cooked_at: null, image_url: null, total_time: null, ...over,
});

function setup(entry: MealPlanEntry, extra: Partial<React.ComponentProps<typeof MealRow>> = {}) {
  const h = { onCook: vi.fn(), onMove: vi.fn(), onRemove: vi.fn(), onLeftovers: vi.fn(), onReminder: vi.fn() };
  render(
    <ThemeProvider><PreferencesProvider>
      <MealRow entry={entry} arrived={false} justCooked={false} hasLeftovers={false} {...h} {...extra} />
    </PreferencesProvider></ThemeProvider>,
  );
  return h;
}
const openMenu = () => fireEvent.click(screen.getByRole('button', { name: /more actions for chili/i }));

describe('MealRow', () => {
  beforeEach(() => { localStorage.clear(); });

  it('a planned meal shows title, servings and one primary button; the rest hide in the menu', () => {
    const h = setup(meal());
    expect(screen.getByText('Chili')).toBeTruthy();
    expect(screen.getByText('4 servings')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^move /i })).toBeNull();
    expect(screen.queryByRole('button', { name: /remove chili/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /mark chili as cooked/i }));
    expect(h.onCook).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  });

  it('the menu holds Move, leftovers, reminder and Remove, each wired to its handler', () => {
    const h = setup(meal());
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: /move chili to another day or meal/i }));
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: /plan leftovers of chili/i }));
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: /set a reminder for chili/i }));
    openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: /remove chili/i }));
    for (const fn of [h.onMove, h.onLeftovers, h.onReminder, h.onRemove]) expect(fn).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
  });

  it('leftovers are not offered when they exist, when the meal is leftovers, or without a handler', () => {
    setup(meal(), { hasLeftovers: true });
    openMenu();
    expect(screen.queryByRole('menuitem', { name: /plan leftovers/i })).toBeNull();
  });

  it('leftovers of leftovers are not offered', () => {
    setup(meal({ leftover_of: 'z' }));
    openMenu();
    expect(screen.queryByRole('menuitem', { name: /plan leftovers/i })).toBeNull();
    expect(screen.getByText('Leftovers')).toBeTruthy();
  });

  it('no reminder item without a handler', () => {
    setup(meal(), { onReminder: undefined });
    openMenu();
    expect(screen.queryByRole('menuitem', { name: /reminder/i })).toBeNull();
  });

  it('a cooked meal is a quiet line: no Mark cooked, no reminder, menu keeps Move and Remove', () => {
    setup(meal({ cooked_at: '2026-10-14T10:00:00', cue: 'after work', remind_time: '17:00' }));
    expect(screen.queryByRole('button', { name: /as cooked/i })).toBeNull();
    expect(screen.queryByTestId('cue-line')).toBeNull();
    expect(screen.getByText('Cooked')).toBeTruthy();
    openMenu();
    expect(screen.queryByRole('menuitem', { name: /set a reminder/i })).toBeNull();
    expect(screen.getByRole('menuitem', { name: /^move chili/i })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: /remove chili/i })).toBeTruthy();
  });

  it('shows the cue and the reminder time on a planned meal', () => {
    setup(meal({ cue: 'after work', remind_time: '17:00' }));
    const line = screen.getByTestId('cue-line');
    expect(within(line).getByText(/after work/)).toBeTruthy();
    expect(line.textContent).toContain('17:00');
  });

  it('is draggable and carries the entry id', () => {
    setup(meal());
    const setData = vi.fn();
    fireEvent.dragStart(screen.getByTestId('meal-card'), { dataTransfer: { setData, effectAllowed: '' } });
    expect(setData).toHaveBeenCalledWith(DRAG_TYPE, encodeDrag({ kind: 'entry', id: 'a' }));
  });
});
