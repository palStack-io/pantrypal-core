import { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { PreferencesProvider } from '../preferences/PreferencesContext';
import type { MealPlanEntry } from '../mealplanApi';
import type { Ghost, PlannerView } from '../utils/mealplan';
import { rangeFor, startOfWeek } from '../utils/mealplan';

vi.mock('../components/Toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }) }));
vi.mock('../api', () => ({
  getFeatures: vi.fn().mockResolvedValue({ quota_mode: 'counted' }),
  getItems: vi.fn().mockResolvedValue([]),
  getExpiringRecipes: vi.fn().mockResolvedValue({ recipes: [] }),
  getRecipes: vi.fn().mockResolvedValue([]),
}));
const recipesApi = vi.hoisted(() => ({ match: vi.fn(), save: vi.fn() }));
vi.mock('../api/recipes', () => ({ matchCommunityRecipes: recipesApi.match, saveCommunityRecipe: recipesApi.save }));
vi.mock('../mealplanApi', async (orig) => ({
  ...(await orig<typeof import('../mealplanApi')>()),
  getMealTimes: vi.fn().mockResolvedValue({ breakfast: '08:00', lunch: '12:30', dinner: '18:30', snack: '15:30' }),
}));

// A stateful stand-in for useMealPlan: the page's own state is what is under test.
const hook = vi.hoisted(() => ({ nextGhosts: [] as unknown[], usePlan: (() => ({})) as () => Record<string, unknown>, spies: {} as Record<string, Mock<(...args: unknown[]) => void>> }));
vi.mock('../hooks/useMealPlan', () => ({ useMealPlan: () => hook.usePlan() }));

import { MealPlanPage } from './MealPlanPage';

const meal = (id: string, plan_date: string, slot: MealPlanEntry['slot'] = 'dinner', title = id): MealPlanEntry => ({
  id, plan_date, slot, recipe_id: null, title, servings: 4, notes: null, source: 'manual', cooked_at: null, image_url: null, total_time: null,
});
const ghost = (plan_date: string, title: string): Ghost => ({
  key: `${plan_date}|dinner`, plan_date, slot: 'dinner', index: 0,
  candidates: [{ recipe_id: 'r', community_id: null, from_community: false, title, servings: 4, reasons: [] }],
});

let setGhostsExternal: (g: Ghost[]) => void = () => undefined;
function useFakePlan(entries: MealPlanEntry[], ghosts: Ghost[], view: PlannerView) {
  const [v, setV] = useState<PlannerView>(view);
  const [anchor, setA] = useState(new Date(2026, 9, 14));
  const [gs, setGs] = useState<Ghost[]>(ghosts);
  setGhostsExternal = setGs;
  return {
    view: v, setView: (x: PlannerView) => { hook.spies.setView(x); setV(x); },
    anchor, setAnchor: (d: Date) => {
      hook.spies.setAnchor(d);
      // like the real hook: ideas belong to the week they were planned for
      if (startOfWeek(d).getTime() !== startOfWeek(anchor).getTime()) setGs([]);
      setA(d);
    },
    range: rangeFor(v, anchor), weekStart: '2026-10-12',
    entries, loading: false, busy: false, setBusy: vi.fn(),
    plans: [], strategy: 'use_it_up', ghosts: gs, gaps: [],
    fresh: { ids: new Set(), dates: new Set() }, justCooked: null,
    load: vi.fn(), reload: vi.fn(), add: hook.spies.add ?? vi.fn(), move: vi.fn(), cook: hook.spies.cook ?? vi.fn(), remove: vi.fn(), leftovers: vi.fn(), setReminder: vi.fn(),
    planWeek: vi.fn(async () => { setGs(hook.nextGhosts as Ghost[]); }), switchStrategy: vi.fn(), clear: vi.fn(), swap: vi.fn(), dismiss: vi.fn(), keep: vi.fn(), keepAll: vi.fn(),
  };
}
function install(entries: MealPlanEntry[], ghosts: Ghost[] = [], view: PlannerView = 'week') {
  hook.spies = { setAnchor: vi.fn(), setView: vi.fn(), cook: vi.fn(), add: vi.fn() };
  hook.nextGhosts = [];
  hook.usePlan = function useInstalledPlan() { return useFakePlan(entries, ghosts, view); };
}
const renderPage = (url = '/meal-plan') => render(<MemoryRouter initialEntries={[url]}><ThemeProvider><PreferencesProvider><MealPlanPage currentUser={null} /></PreferencesProvider></ThemeProvider></MemoryRouter>);
const flush = () => act(async () => { await Promise.resolve(); });

describe('MealPlanPage: week strip and one open day', () => {
  beforeEach(async () => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 14, 12)); // Wed 14 Oct 2026
  });
  afterEach(() => { vi.useRealTimers(); });

  it('opens on today when today is in the week', async () => {
    install([meal('a', '2026-10-14', 'dinner', 'Chili')]);
    renderPage(); await flush();
    expect(screen.getByRole('region', { name: /october 14.*today/i })).toBeTruthy();
    expect(within(screen.getByRole('region', { name: /october 14/i })).getByText('Chili')).toBeTruthy();
  });

  it('clicking a chip opens that day', async () => {
    install([meal('a', '2026-10-16', 'dinner', 'Pie')]);
    renderPage(); await flush();
    fireEvent.click(within(screen.getByRole('group', { name: 'Week' })).getByRole('button', { name: /october 16/i }));
    expect(screen.getByRole('region', { name: /october 16/i })).toBeTruthy();
    expect(screen.queryByRole('region', { name: /october 14/i })).toBeNull();
  });

  it('Next keeps the same weekday open in the new week', async () => {
    install([]);
    renderPage(); await flush();
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByRole('region', { name: /october 21/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /previous/i }));
    fireEvent.click(screen.getByRole('button', { name: /previous/i }));
    expect(screen.getByRole('region', { name: /october 7/i })).toBeTruthy();
  });

  it('Today returns to today', async () => {
    install([]);
    renderPage(); await flush();
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(screen.getByRole('region', { name: /october 14.*today/i })).toBeTruthy();
  });

  it('a Month cell in another week opens that very day', async () => {
    install([meal('z', '2026-10-27', 'dinner', 'Far away')], [], 'month');
    renderPage(); await flush();
    fireEvent.click(screen.getByRole('button', { name: /tuesday, october 27/i }));
    expect(hook.spies.setView).toHaveBeenCalledWith('week');
    expect(hook.spies.setAnchor).toHaveBeenCalledWith(new Date(2026, 9, 27));
    expect(screen.getByRole('region', { name: /october 27/i })).toBeTruthy();
    expect(within(screen.getByRole('region', { name: /october 27/i })).getByText('Far away')).toBeTruthy();
  });

  it('ideas show as a review list, not the day panel', async () => {
    install([], [ghost('2026-10-15', 'Spinach pasta')]);
    renderPage(); await flush();
    expect(screen.getByTestId('idea-review')).toBeTruthy();
    expect(screen.queryByRole('region', { name: /october 14/i })).toBeNull();
  });

  it('clicking a chip during review shows that day, keeps the ideas waiting, and Review returns', async () => {
    install([], [ghost('2026-10-15', 'Spinach pasta')]);
    renderPage(); await flush();
    fireEvent.click(within(screen.getByRole('group', { name: 'Week' })).getByRole('button', { name: /october 16/i }));
    expect(screen.queryByTestId('idea-review')).toBeNull();
    expect(screen.getByRole('region', { name: /october 16/i })).toBeTruthy();
    expect(screen.getByText('1 idea waiting')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(screen.getByTestId('idea-review')).toBeTruthy();
  });

  it('when the ideas are gone the review closes and the day returns', async () => {
    install([], [ghost('2026-10-15', 'Spinach pasta')]);
    renderPage(); await flush();
    act(() => setGhostsExternal([]));
    expect(screen.queryByTestId('idea-review')).toBeNull();
    expect(screen.getByRole('region', { name: /october 14/i })).toBeTruthy();
  });

  it('after all ideas are kept, the open day goes to the first kept day', async () => {
    install([], [ghost('2026-10-17', 'B'), ghost('2026-10-15', 'A')]);
    renderPage(); await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Keep all' }));
    act(() => setGhostsExternal([]));
    expect(screen.getByRole('region', { name: /october 15/i })).toBeTruthy();
  });

  it('a week with meals and no ideas shows no banner', async () => {
    install([meal('a', '2026-10-14')]);
    renderPage(); await flush();
    expect(screen.queryByTestId('plan-banner')).toBeNull();
  });

  it('pressing Plan my week while ideas are waiting opens the new list', async () => {
    install([], [ghost('2026-10-15', 'Old idea')]);
    renderPage(); await flush();
    fireEvent.click(within(screen.getByRole('group', { name: 'Week' })).getByRole('button', { name: /october 16/i }));
    expect(screen.queryByTestId('idea-review')).toBeNull();
    hook.nextGhosts = [ghost('2026-10-15', 'New A'), ghost('2026-10-16', 'New B')];
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Plan my week' })); });
    expect(screen.getByTestId('idea-review')).toBeTruthy();
    expect(screen.getByText('2 ideas for your week')).toBeTruthy();
  });

  it('Plan my week that finds nothing leaves no empty review list', async () => {
    install([meal('a', '2026-10-14')]);
    renderPage(); await flush();
    hook.nextGhosts = [];
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Plan my week' })); });
    expect(screen.queryByTestId('idea-review')).toBeNull();
    expect(screen.getByRole('region', { name: /october 14/i })).toBeTruthy();
  });

  it('a failed Keep all does not move the open day later, when leaving the week clears the ideas', async () => {
    install([], [ghost('2026-10-15', 'A'), ghost('2026-10-17', 'B')]);
    renderPage(); await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Keep all' })); // the fake keepAll does nothing: ideas stay
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(screen.getByRole('region', { name: /october 21/i })).toBeTruthy();
  });

  it('opening a day from the strip keeps focus on its chip', async () => {
    install([]);
    renderPage(); await flush();
    const chip = within(screen.getByRole('group', { name: 'Week' })).getByRole('button', { name: /october 16/i });
    chip.focus();
    fireEvent.click(chip);
    expect(document.activeElement).toBe(chip);
  });
});

describe('MealPlanPage: cooking from the plan counts as used (research wave 2)', () => {
  beforeEach(async () => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 14, 12));
  });
  afterEach(() => { vi.useRealTimers(); });

  it('a recipe meal asks whether to take what it used out of the pantry, and Yes says so', async () => {
    const chili = { ...meal('c', '2026-10-14', 'dinner', 'Chili'), recipe_id: 'r1' };
    install([chili]);
    renderPage(); await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Mark Chili as cooked' }));
    expect(hook.spies.cook).not.toHaveBeenCalled();
    expect(screen.getByText('Take what you used out of the pantry?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, take it out' }));
    expect(hook.spies.cook).toHaveBeenCalledWith(chili, true);
  });

  it('a meal with no recipe is just marked cooked, no question', async () => {
    const soup = meal('s', '2026-10-14', 'dinner', 'Soup');
    install([soup]);
    renderPage(); await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Mark Soup as cooked' }));
    expect(hook.spies.cook).toHaveBeenCalledWith(soup);
    expect(screen.queryByText('Take what you used out of the pantry?')).toBeNull();
  });
});


describe('MealPlanPage: Month at phone width is a list (polish wave 2, S4)', () => {
  const realMatchMedia = window.matchMedia;
  beforeEach(async () => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 14, 12)); // Wed 14 Oct 2026
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('max-width: 639px'), media: query, onchange: null,
      addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => { vi.useRealTimers(); window.matchMedia = realMatchMedia; });

  it('lists only the days with meals, plus today, in date order', async () => {
    install([meal('b', '2026-10-27', 'dinner', 'Stew'), meal('a', '2026-10-03', 'lunch', 'Soup')], [], 'month');
    renderPage(); await flush();
    const list = screen.getByRole('list', { name: 'Month' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toMatch(/October 3/);
    expect(rows[0].textContent).toMatch(/Soup/);
    expect(rows[1].textContent).toMatch(/October 14/);
    expect(rows[1].textContent).toMatch(/Nothing planned/);
    expect(rows[2].textContent).toMatch(/Stew/);
    expect(screen.queryByRole('button', { name: /thursday, october 1\b/i })).toBeNull();
  });

  it('tapping a day opens it in the week view', async () => {
    install([meal('b', '2026-10-27', 'dinner', 'Stew')], [], 'month');
    renderPage(); await flush();
    fireEvent.click(screen.getByRole('button', { name: /tuesday, october 27/i }));
    expect(hook.spies.setView).toHaveBeenCalledWith('week');
    expect(within(screen.getByRole('region', { name: /october 27/i })).getByText('Stew')).toBeTruthy();
  });

  it('Add on today opens the add sheet for today', async () => {
    install([], [], 'month');
    renderPage(); await flush();
    fireEvent.click(within(screen.getByRole('list', { name: 'Month' })).getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});
