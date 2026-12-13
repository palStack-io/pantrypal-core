import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { MealPlanEntry, SuggestedPlan } from '../mealplanApi';

const toast = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
vi.mock('../components/Toast', () => ({ useToast: () => toast }));

const api = vi.hoisted(() => ({
  getMealPlan: vi.fn(), createMealEntry: vi.fn(), createMealEntriesBulk: vi.fn(), updateMealEntry: vi.fn(),
  deleteMealEntry: vi.fn(), markMealCooked: vi.fn(), suggestMealPlans: vi.fn(), planLeftovers: vi.fn(),
}));
vi.mock('../mealplanApi', async (orig) => ({ ...(await orig<typeof import('../mealplanApi')>()), ...api }));

import { useMealPlan } from './useMealPlan';

const entry = (id: string, plan_date: string, slot: MealPlanEntry['slot'] = 'dinner'): MealPlanEntry => ({
  id, plan_date, slot, recipe_id: null, title: id, servings: null, notes: null, source: 'manual', cooked_at: null, image_url: null, total_time: null,
});
const alt = (title: string, extra = {}) => ({ recipe_id: `r-${title}`, community_id: null, from_community: false, title, servings: 4, reasons: [], ...extra });
const plan = (entries: SuggestedPlan['entries'], gaps: SuggestedPlan['gaps'] = []): SuggestedPlan =>
  ({ key: 'use_it_up', title: 'Use it up first', summary: '', entries, gaps, saves: [], saved_count: 0 });
const suggested = (title: string, date: string, alternatives = [] as ReturnType<typeof alt>[], extra = {}) =>
  ({ ...alt(title, extra), plan_date: date, slot: 'dinner' as const, source: 'suggested' as const, alternatives });

async function mounted(initial: MealPlanEntry[] = []) {
  api.getMealPlan.mockResolvedValue(initial);
  const h = renderHook(() => useMealPlan());
  await waitFor(() => expect(h.result.current.loading).toBe(false));
  return h;
}

beforeEach(() => { vi.clearAllMocks(); });

describe('useMealPlan', () => {
  it('ideas belong to the week they were planned for: leaving the week clears them', async () => {
    const h = await mounted();
    api.suggestMealPlans.mockResolvedValue([plan([suggested('Pie', '2026-10-14', [alt('Soup')])])]);
    await act(() => h.result.current.planWeek());
    expect(h.result.current.ghosts).toHaveLength(1);
    const nextWeek = new Date(h.result.current.anchor.getFullYear(), h.result.current.anchor.getMonth(), h.result.current.anchor.getDate() + 7);
    await act(async () => { h.result.current.setAnchor(nextWeek); });
    await waitFor(() => expect(h.result.current.ghosts).toHaveLength(0));
  });

  it('planning shows ghosts and saves NOTHING', async () => {
    const h = await mounted();
    api.suggestMealPlans.mockResolvedValue([plan([suggested('Pie', '2026-10-14', [alt('Soup')])])]);
    await act(() => h.result.current.planWeek());
    expect(h.result.current.ghosts).toHaveLength(1);
    expect(api.createMealEntry).not.toHaveBeenCalled();
    expect(api.createMealEntriesBulk).not.toHaveBeenCalled();
  });

  it('keeping a ghost saves exactly that meal and removes the ghost', async () => {
    const h = await mounted();
    api.suggestMealPlans.mockResolvedValue([plan([suggested('Pie', '2026-10-14'), suggested('Stew', '2026-10-15')])]);
    await act(() => h.result.current.planWeek());
    api.createMealEntry.mockResolvedValue(entry('new', '2026-10-14'));
    await act(() => h.result.current.keep(h.result.current.ghosts[0].key));
    expect(api.createMealEntry).toHaveBeenCalledTimes(1);
    expect(api.createMealEntry.mock.calls[0][0]).toMatchObject({ title: 'Pie', recipe_id: 'r-Pie', source: 'suggested' });
    expect(h.result.current.ghosts.map((g) => g.candidates[0].title)).toEqual(['Stew']);
  });

  it('keep all is all-or-nothing: a refused batch leaves every ghost on the board', async () => {
    const h = await mounted();
    api.suggestMealPlans.mockResolvedValue([plan([suggested('Pie', '2026-10-14'), suggested('Stew', '2026-10-15')])]);
    await act(() => h.result.current.planWeek());
    api.createMealEntriesBulk.mockRejectedValue(new Error('nope'));
    await act(() => h.result.current.keepAll());
    expect(h.result.current.ghosts).toHaveLength(2);
    expect(toast.error).toHaveBeenCalled();
  });

  it('keep all saves them in one request and clears the ghosts', async () => {
    const h = await mounted();
    api.suggestMealPlans.mockResolvedValue([plan([suggested('Pie', '2026-10-14'), suggested('Stew', '2026-10-15')])]);
    await act(() => h.result.current.planWeek());
    api.createMealEntriesBulk.mockResolvedValue([]);
    await act(() => h.result.current.keepAll());
    expect(api.createMealEntriesBulk).toHaveBeenCalledTimes(1);
    expect(api.createMealEntriesBulk.mock.calls[0][0]).toHaveLength(2);
    expect(h.result.current.ghosts).toHaveLength(0);
  });

  it('swap, dismiss and clear change only what is on screen', async () => {
    const h = await mounted();
    api.suggestMealPlans.mockResolvedValue([plan([suggested('Pie', '2026-10-14', [alt('Soup')]), suggested('Stew', '2026-10-15')])]);
    await act(() => h.result.current.planWeek());
    const key = h.result.current.ghosts[0].key;
    act(() => h.result.current.swap(key));
    expect(h.result.current.ghosts[0].index).toBe(1);
    act(() => h.result.current.dismiss(key));
    expect(h.result.current.ghosts).toHaveLength(1);
    act(() => h.result.current.clear());
    expect(h.result.current.ghosts).toHaveLength(0);
    expect(api.createMealEntry).not.toHaveBeenCalled();
  });

  it('a move that the server refuses snaps the meal back and says so kindly', async () => {
    const h = await mounted([entry('a', '2026-10-14')]);
    api.updateMealEntry.mockRejectedValue(new Error('no'));
    await act(() => h.result.current.move('a', '2026-10-16', 'lunch'));
    const e = h.result.current.entries[0];
    expect(e.plan_date).toBe('2026-10-14');
    expect(e.slot).toBe('dinner');
    expect(toast.error).toHaveBeenCalled();
  });

  it('a successful move updates the board at once and marks only that meal as arrived', async () => {
    const h = await mounted([entry('a', '2026-10-14')]);
    api.updateMealEntry.mockResolvedValue({});
    await act(() => h.result.current.move('a', '2026-10-16', 'lunch'));
    expect(h.result.current.entries[0]).toMatchObject({ plan_date: '2026-10-16', slot: 'lunch' });
    expect([...h.result.current.fresh.ids]).toEqual(['a']);
  });

  it('loading or paging never marks anything as arrived (no replayed motion)', async () => {
    const h = await mounted([entry('a', '2026-10-14')]);
    expect(h.result.current.fresh.ids.size).toBe(0);
    api.getMealPlan.mockResolvedValue([entry('a', '2026-10-14'), entry('b', '2026-10-15')]);
    await act(() => h.result.current.load());
    expect(h.result.current.fresh.ids.size).toBe(0);
  });

  it('adding a meal marks the new one as arrived', async () => {
    const h = await mounted([entry('a', '2026-10-14')]);
    api.createMealEntry.mockResolvedValue(entry('b', '2026-10-15'));
    api.getMealPlan.mockResolvedValue([entry('a', '2026-10-14'), entry('b', '2026-10-15')]);
    await act(() => h.result.current.add({ plan_date: '2026-10-15', slot: 'dinner', title: 'b' }));
    expect([...h.result.current.fresh.ids]).toEqual(['b']);
  });
});

describe('useMealPlan: planning starts today', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 13, 12)); }); // a Sunday
  afterEach(() => { vi.useRealTimers(); });

  it('asks only for the days left in the week, from today', async () => {
    api.getMealPlan.mockResolvedValue([]);
    api.suggestMealPlans.mockResolvedValue([]);
    const { result } = renderHook(() => useMealPlan());
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await result.current.planWeek(); });
    expect(api.suggestMealPlans).toHaveBeenCalledWith('2026-12-13', 1, ['dinner']);
  });
});

describe('useMealPlan: never silent', () => {
  it('when every slot already has a meal, planning says so instead of showing nothing', async () => {
    const h = await mounted([entry('a', '2026-10-14')]);
    api.suggestMealPlans.mockResolvedValue([plan([suggested('Pie', '2026-10-14')])]);
    await act(() => h.result.current.planWeek());
    expect(h.result.current.ghosts).toHaveLength(0);
    expect(toast.info).toHaveBeenCalledWith("Every dinner this week already has a plan.");
  });

  it('when nothing fits at all, it says that instead', async () => {
    const h = await mounted();
    api.suggestMealPlans.mockResolvedValue([plan([])]);
    await act(() => h.result.current.planWeek());
    expect(toast.info).toHaveBeenCalledWith("Add a few recipes first and we'll build plans from them.");
  });
});

describe('useMealPlan: leftovers and the reminder', () => {
  it('plans leftovers with the clients own title and marks them as arrived', async () => {
    const h = await mounted([entry('a', '2026-10-14')]);
    api.planLeftovers.mockResolvedValue(entry('b', '2026-10-15', 'lunch'));
    api.getMealPlan.mockResolvedValue([entry('a', '2026-10-14'), entry('b', '2026-10-15', 'lunch')]);
    await act(() => h.result.current.leftovers(h.result.current.entries[0]));
    expect(api.planLeftovers).toHaveBeenCalledWith('a', { title: 'Leftovers: a' });
    expect([...h.result.current.fresh.ids]).toEqual(['b']);
  });

  it('says so kindly when leftovers already exist (409), and generically otherwise', async () => {
    const h = await mounted([entry('a', '2026-10-14')]);
    api.planLeftovers.mockRejectedValueOnce({ response: { status: 409 } });
    await act(() => h.result.current.leftovers(h.result.current.entries[0]));
    expect(toast.error).toHaveBeenLastCalledWith('Leftovers are already planned for this meal.');
    api.planLeftovers.mockRejectedValueOnce(new Error('boom'));
    await act(() => h.result.current.leftovers(h.result.current.entries[0]));
    expect(toast.error).toHaveBeenLastCalledWith("We couldn't plan the leftovers. Try again.");
  });

  it('saves the cue and ONE reminder; empty clears them and says so', async () => {
    const h = await mounted([entry('a', '2026-10-14')]);
    api.updateMealEntry.mockResolvedValue({});
    await act(() => h.result.current.setReminder(h.result.current.entries[0], 'after work', '17:00'));
    expect(api.updateMealEntry).toHaveBeenCalledWith('a', { cue: 'after work', remind_time: '17:00' });
    expect(toast.success).toHaveBeenLastCalledWith('Reminder set. It goes into your calendar download.');
    await act(() => h.result.current.setReminder(h.result.current.entries[0], '', ''));
    expect(toast.success).toHaveBeenLastCalledWith('Reminder removed.');
  });

  it('a refused reminder does not pretend it saved', async () => {
    const h = await mounted([entry('a', '2026-10-14')]);
    api.updateMealEntry.mockRejectedValue(new Error('no'));
    await act(() => h.result.current.setReminder(h.result.current.entries[0], 'x', '17:00'));
    expect(toast.error).toHaveBeenLastCalledWith("We couldn't save that reminder. Try again.");
  });
});
