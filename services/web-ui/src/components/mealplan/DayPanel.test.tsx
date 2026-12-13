import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';
import { DRAG_TYPE, encodeDrag, ghostsFromPlan } from '../../utils/mealplan';
import type { MealPlanEntry, SuggestedPlan } from '../../mealplanApi';
import { DayPanel } from './DayPanel';

const meal = (id: string, plan_date: string, slot: MealPlanEntry['slot'] = 'dinner', title = id): MealPlanEntry => ({
  id, plan_date, slot, recipe_id: null, title, servings: 4, notes: null, source: 'manual', cooked_at: null, image_url: null, total_time: null,
});

type Props = React.ComponentProps<typeof DayPanel>;
function tree(entries: MealPlanEntry[], ghosts: Props['ghosts'] = [], over: Partial<Props> = {}) {
  const h = { onAdd: vi.fn(), onDrop: vi.fn(), onCook: vi.fn(), onMove: vi.fn(), onRemove: vi.fn(), onKeep: vi.fn(), onSwap: vi.fn(), onDismiss: vi.fn() };
  const iso = over.iso ?? '2026-10-14';
  const props: Props = {
    iso, isToday: false, entries: entries.filter((e) => e.plan_date === iso), allEntries: entries, ghosts, busy: false,
    freshIds: new Set(), freshDates: new Set(), justCooked: null, ...h, ...over,
  };
  return { h, ui: (p: Props) => <ThemeProvider><PreferencesProvider><DayPanel {...p} /></PreferencesProvider></ThemeProvider>, props };
}
function setup(entries: MealPlanEntry[], ghosts: Props['ghosts'] = [], over: Partial<Props> = {}) {
  const t = tree(entries, ghosts, over);
  const r = render(t.ui(t.props));
  return { ...t, rerender: r.rerender };
}
const dt = (payload: object | null) => ({ types: payload ? [DRAG_TYPE] : ['text/plain'], getData: () => (payload ? encodeDrag(payload as never) : 'hello'), setData: vi.fn() });

describe('DayPanel', () => {
  beforeEach(() => { localStorage.clear(); });

  it('is a region named by the date, with today marked', () => {
    setup([], [], { isToday: true });
    expect(screen.getByRole('region', { name: /october 14.*today/i })).toBeTruthy();
  });

  it('an empty dinner offers an add link that names the day and meal', () => {
    const { h } = setup([]);
    fireEvent.click(within(screen.getByTestId('slot-2026-10-14|dinner')).getByRole('button', { name: /add dinner on october 14/i }));
    expect(h.onAdd).toHaveBeenCalledWith('2026-10-14', 'dinner');
  });

  it('"Add another" appears only on a slot that already has a meal', () => {
    const { h } = setup([meal('a', '2026-10-14', 'dinner', 'Chili')]);
    const dinner = screen.getByTestId('slot-2026-10-14|dinner');
    fireEvent.click(within(dinner).getByText(/add another dinner/i));
    expect(h.onAdd).toHaveBeenCalledWith('2026-10-14', 'dinner');
    expect(within(screen.getByTestId('slot-2026-10-14|lunch')).queryByText(/add another/i)).toBeNull();
  });

  it('shows every meal in a crowded slot, with no "+N more"', () => {
    setup(['a', 'b', 'c', 'd', 'e'].map((id) => meal(id, '2026-10-14', 'dinner', `Meal ${id}`)));
    expect(within(screen.getByTestId('slot-2026-10-14|dinner')).getAllByTestId('meal-card')).toHaveLength(5);
    expect(screen.queryByText(/more/i)).toBeNull();
  });

  it('dropping a meal on a slot reports the day and slot, also onto an occupied slot', () => {
    const { h } = setup([meal('a', '2026-10-14', 'dinner', 'Already here')]);
    const payload = { kind: 'recipe', recipe_id: 'r1', title: 'Pie', servings: 4 };
    const slot = screen.getByTestId('slot-2026-10-14|dinner');
    fireEvent.dragOver(slot, { dataTransfer: dt(payload) });
    fireEvent.drop(slot, { dataTransfer: dt(payload) });
    expect(h.onDrop).toHaveBeenCalledWith(payload, '2026-10-14', 'dinner');
    expect(screen.getByText('Already here')).toBeTruthy();
  });

  it('ignores a drag that is not ours', () => {
    const { h } = setup([]);
    const slot = screen.getByTestId('slot-2026-10-14|dinner');
    fireEvent.dragOver(slot, { dataTransfer: dt(null) });
    fireEvent.drop(slot, { dataTransfer: dt(null) });
    expect(h.onDrop).not.toHaveBeenCalled();
  });

  it('a ghost shows its reason with Keep and Swap wired to the date|slot key', () => {
    const plan = { key: 'use_it_up', title: 't', summary: '', saves: [], saved_count: 0, gaps: [], entries: [{
      recipe_id: 'r', community_id: null, from_community: false, title: 'Spinach pie', servings: 4, reasons: [{ item: 'Spinach', expires_on: '2026-10-15' }],
      plan_date: '2026-10-14', slot: 'dinner' as const, source: 'suggested' as const,
      alternatives: [{ recipe_id: 'r2', community_id: null, from_community: false, title: 'Soup', servings: 4, reasons: [] }],
    }] } as SuggestedPlan;
    const { h } = setup([], ghostsFromPlan(plan, []));
    const ghost = within(screen.getByTestId('slot-2026-10-14|dinner')).getByTestId('ghost-card');
    expect(ghost.textContent).toContain('uses Spinach');
    fireEvent.click(within(ghost).getByRole('button', { name: /^keep /i }));
    fireEvent.click(within(ghost).getByRole('button', { name: /swap/i }));
    expect(h.onKeep).toHaveBeenCalledWith('2026-10-14|dinner');
    expect(h.onSwap).toHaveBeenCalledWith('2026-10-14|dinner');
  });

  it('a meal that just arrived is shown', () => {
    setup([meal('a', '2026-10-14', 'dinner', 'New one')], [], { freshIds: new Set(['a']) });
    expect(screen.getByText('New one')).toBeTruthy();
  });

  it('announces the day and its meal count when the day changes, without moving focus', () => {
    const entries = [meal('a', '2026-10-14', 'dinner', 'Chili'), meal('b', '2026-10-15', 'lunch', 'Wrap'), meal('c', '2026-10-15', 'dinner', 'Pie')];
    const t = tree(entries);
    const { rerender, container } = render(t.ui(t.props));
    const live = () => container.querySelector('[aria-live="polite"]')!.textContent;
    expect(live()).toMatch(/october 14: 1 meal$/i);
    const button = screen.getAllByRole('button')[0];
    button.focus();
    const next = tree(entries, [], { iso: '2026-10-15' });
    rerender(next.ui(next.props));
    expect(live()).toMatch(/october 15: 2 meals$/i);
    expect(document.activeElement).toBe(button);
  });
});
