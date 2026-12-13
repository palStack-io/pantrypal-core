import { describe, expect, it } from 'vitest';
import type { MealPlanEntry } from '../mealplanApi';
import { toLocalISODate } from './dateUtils';
import { addDays, chipSummary, googleSubscribeUrl, groupByDate, monthGrid, pickOpenDay, rangeFor, shiftAnchor, startOfWeek, weekDays, type Ghost } from './mealplan';

const entry = (over: Partial<MealPlanEntry>): MealPlanEntry => ({
  id: 'x', plan_date: '2026-10-13', slot: 'dinner', recipe_id: null, title: 'T', servings: null,
  notes: null, source: 'manual', cooked_at: null, image_url: null, total_time: null, ...over,
});

describe('week math', () => {
  it('starts weeks on Monday', () => {
    // 2026-10-13 is a Tuesday
    expect(toLocalISODate(startOfWeek(new Date(2026, 9, 13)))).toBe('2026-10-12');
    // a Sunday belongs to the week that STARTED the Monday before it
    expect(toLocalISODate(startOfWeek(new Date(2026, 9, 18)))).toBe('2026-10-12');
    // a Monday is its own week start
    expect(toLocalISODate(startOfWeek(new Date(2026, 9, 12)))).toBe('2026-10-12');
  });

  it('returns seven consecutive days', () => {
    const days = weekDays(new Date(2026, 9, 15)).map(toLocalISODate);
    expect(days[0]).toBe('2026-10-12');
    expect(days[6]).toBe('2026-10-18');
    expect(days).toHaveLength(7);
  });

  it('addDays crosses month and year boundaries on the local calendar', () => {
    expect(toLocalISODate(addDays(new Date(2026, 11, 31), 1))).toBe('2027-01-01');
    expect(toLocalISODate(addDays(new Date(2026, 2, 1), -1))).toBe('2026-02-28');
  });
});

describe('month grid', () => {
  it('covers whole Monday-to-Sunday weeks', () => {
    const grid = monthGrid(new Date(2026, 9, 20)); // October 2026
    expect(grid.length % 7).toBe(0);
    expect(grid[0].getDay()).toBe(1); // Monday
    expect(grid[grid.length - 1].getDay()).toBe(0); // Sunday
    expect(toLocalISODate(grid[0])).toBe('2026-09-28'); // Oct 1 is a Thursday
    expect(toLocalISODate(grid[grid.length - 1])).toBe('2026-11-01');
  });

  it('a month that starts on Monday has no leading spill-over', () => {
    // June 2026 starts on a Monday
    expect(toLocalISODate(monthGrid(new Date(2026, 5, 10))[0])).toBe('2026-06-01');
  });
});

describe('ranges and navigation', () => {
  it('week range is the visible week', () => {
    expect(rangeFor('week', new Date(2026, 9, 14))).toEqual({ start: '2026-10-12', end: '2026-10-18' });
  });

  it('month range includes spill-over days so they can show their meals', () => {
    expect(rangeFor('month', new Date(2026, 9, 14))).toEqual({ start: '2026-09-28', end: '2026-11-01' });
  });

  it('shifts by a week or by a month', () => {
    expect(toLocalISODate(shiftAnchor('week', new Date(2026, 9, 14), 1))).toBe('2026-10-21');
    expect(toLocalISODate(shiftAnchor('month', new Date(2026, 9, 14), 1))).toBe('2026-11-01');
    expect(toLocalISODate(shiftAnchor('month', new Date(2026, 0, 14), -1))).toBe('2025-12-01');
  });
});

describe('toLocalISODate', () => {
  it('uses the local calendar, never UTC', () => {
    // 23:30 local on the 13th must stay the 13th even where UTC is already the 14th
    expect(toLocalISODate(new Date(2026, 9, 13, 23, 30))).toBe('2026-10-13');
  });
});

describe('groupByDate', () => {
  it('groups by day and orders slots breakfast to snack', () => {
    const grouped = groupByDate([
      entry({ id: 'a', slot: 'snack' }),
      entry({ id: 'b', slot: 'breakfast' }),
      entry({ id: 'c', slot: 'dinner' }),
      entry({ id: 'd', plan_date: '2026-10-14', slot: 'lunch' }),
    ]);
    expect(grouped['2026-10-13'].map((e) => e.id)).toEqual(['b', 'c', 'a']);
    expect(grouped['2026-10-14']).toHaveLength(1);
  });
});

describe('googleSubscribeUrl', () => {
  it('passes the webcal link as an encoded cid so Google subscribes instead of importing', () => {
    expect(googleSubscribeUrl('webcal://pantry.example/api/meal-plan/feed/abc.ics')).toBe(
      'https://calendar.google.com/calendar/r?cid=webcal%3A%2F%2Fpantry.example%2Fapi%2Fmeal-plan%2Ffeed%2Fabc.ics',
    );
  });
});

// ── Ghost suggestions ────────────────────────────────────────────────────────

import { decodeDrag, encodeDrag, ghostCurrent, ghostsFromPlan, ghostToEntry, openGaps, removeGhost, swapGhost, slotKey } from './mealplan';
import type { SuggestedPlan } from '../mealplanApi';

const alt = (title: string, extra: Record<string, unknown> = {}) => ({ recipe_id: `r-${title}`, community_id: null, from_community: false, title, servings: 4, reasons: [], ...extra });
const plan: SuggestedPlan = {
  key: 'use_it_up', title: 'Use it up first', summary: '', saved_count: 1, saves: [],
  entries: [
    { ...alt('Spinach pie'), plan_date: '2026-10-14', slot: 'dinner', source: 'suggested', alternatives: [alt('Spinach soup'), alt('Spinach curry')] },
    { ...alt('Soup'), plan_date: '2026-10-15', slot: 'dinner', source: 'suggested', alternatives: [] },
  ],
  gaps: [{ plan_date: '2026-10-16', slot: 'dinner', alternatives: [] }, { plan_date: '2026-10-17', slot: 'dinner' }],
};
const meal = (date: string, slot: 'dinner' | 'lunch' = 'dinner'): MealPlanEntry => ({
  id: `${date}-${slot}`, plan_date: date, slot, recipe_id: null, title: 'x', servings: null, notes: null, source: 'manual', cooked_at: null, image_url: null, total_time: null,
});

describe('ghosts', () => {
  it('a ghost carries the pick first and its alternatives after it', () => {
    const [g] = ghostsFromPlan(plan, []);
    expect(g.key).toBe(slotKey('2026-10-14', 'dinner'));
    expect(g.candidates.map((c) => c.title)).toEqual(['Spinach pie', 'Spinach soup', 'Spinach curry']);
    expect(ghostCurrent(g).title).toBe('Spinach pie');
  });

  it('a slot that already holds a meal gets no ghost, and no gap', () => {
    const taken = [meal('2026-10-14'), meal('2026-10-16')];
    expect(ghostsFromPlan(plan, taken).map((g) => g.plan_date)).toEqual(['2026-10-15']);
    expect(openGaps(plan, taken).map((g) => g.plan_date)).toEqual(['2026-10-17']);
  });

  it('a meal in another slot of the same day does not block the ghost', () => {
    expect(ghostsFromPlan(plan, [meal('2026-10-14', 'lunch')])).toHaveLength(2);
  });

  it('swap cycles through the candidates and wraps; a ghost with no alternatives stays put', () => {
    let gs = ghostsFromPlan(plan, []);
    const k = gs[0].key;
    gs = swapGhost(gs, k); expect(ghostCurrent(gs[0]).title).toBe('Spinach soup');
    gs = swapGhost(gs, k); gs = swapGhost(gs, k); expect(ghostCurrent(gs[0]).title).toBe('Spinach pie');
    const lone = gs[1];
    expect(swapGhost(gs, lone.key)[1].index).toBe(0);
  });

  it('removing one ghost leaves the rest', () => {
    const gs = ghostsFromPlan(plan, []);
    expect(removeGhost(gs, gs[0].key)).toHaveLength(1);
  });

  it('a kept ghost becomes a plain suggested entry for the chosen candidate', () => {
    let gs = ghostsFromPlan(plan, []);
    gs = swapGhost(gs, gs[0].key);
    expect(ghostToEntry(gs[0], null)).toEqual({ plan_date: '2026-10-14', slot: 'dinner', recipe_id: 'r-Spinach soup', title: 'Spinach soup', servings: 4, source: 'suggested' });
    expect(ghostToEntry(gs[0], 'forked-id').recipe_id).toBe('forked-id'); // a community recipe, once forked
  });
});

describe('drag payloads', () => {
  it('round-trips both kinds and rejects anything that is not ours', () => {
    expect(decodeDrag(encodeDrag({ kind: 'entry', id: 'a' }))).toEqual({ kind: 'entry', id: 'a' });
    const r = { kind: 'recipe' as const, recipe_id: 'r', title: 'Pie', servings: 4 };
    expect(decodeDrag(encodeDrag(r))).toEqual(r);
    for (const bad of ['', 'nope', '{"kind":"entry"}', '{"kind":"x"}', null, undefined]) expect(decodeDrag(bad as string)).toBeNull();
  });
});

describe('pickOpenDay', () => {
  const week = ['2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18'];
  it('opens the requested day when it is in the week', () => {
    expect(pickOpenDay(week, '2026-10-15', '2026-10-13')).toBe('2026-10-15');
  });
  it('opens today when nothing is requested and today is in the week', () => {
    expect(pickOpenDay(week, null, '2026-10-13')).toBe('2026-10-13');
  });
  it('opens the first day when neither is in the week', () => {
    expect(pickOpenDay(week, null, '2026-11-01')).toBe('2026-10-12');
  });
  it('ignores a requested day outside the week', () => {
    expect(pickOpenDay(week, '2026-10-25', '2026-10-14')).toBe('2026-10-14');
    expect(pickOpenDay(week, '2026-10-25', '2026-11-01')).toBe('2026-10-12');
  });
});

describe('chipSummary', () => {
  const ghost = (plan_date: string, slot: Ghost['slot'], title: string): Ghost => ({
    key: `${plan_date}|${slot}`, plan_date, slot, index: 0,
    candidates: [{ recipe_id: 'r', community_id: null, from_community: false, title, servings: 4, reasons: [] }],
  });
  const D = '2026-10-13';
  it('names a single dinner', () => {
    expect(chipSummary(D, [entry({ title: 'Chili' })], [])).toEqual({ kind: 'dinner', title: 'Chili', extra: 0, idea: false, cooked: false });
  });
  it('counts extra dinners after the first in array order', () => {
    const r = chipSummary(D, [entry({ id: 'a', title: 'Chili' }), entry({ id: 'b', title: 'Pie' })], []);
    expect(r).toEqual({ kind: 'dinner', title: 'Chili', extra: 1, idea: false, cooked: false });
  });
  it('marks a cooked dinner', () => {
    const r = chipSummary(D, [entry({ cooked_at: '2026-10-13T10:00:00' })], []);
    expect(r).toMatchObject({ kind: 'dinner', cooked: true });
  });
  it('shows a ghost dinner as an idea', () => {
    expect(chipSummary(D, [], [ghost(D, 'dinner', 'Spinach pasta')])).toEqual({ kind: 'dinner', title: 'Spinach pasta', extra: 0, idea: true, cooked: false });
  });
  it('a real dinner wins over a ghost on the same slot', () => {
    const r = chipSummary(D, [entry({ title: 'Chili' })], [ghost(D, 'dinner', 'Spinach pasta')]);
    expect(r).toMatchObject({ title: 'Chili', idea: false });
  });
  it('a day with only lunch is a meals count, never nothing', () => {
    expect(chipSummary(D, [entry({ slot: 'lunch' })], [])).toEqual({ kind: 'meals', count: 1 });
  });
  it('a lunch plus a ghost dinner shows the idea', () => {
    expect(chipSummary(D, [entry({ slot: 'lunch' })], [ghost(D, 'dinner', 'Soup')])).toMatchObject({ kind: 'dinner', idea: true, title: 'Soup' });
  });
  it('nothing planned', () => {
    expect(chipSummary(D, [], [])).toEqual({ kind: 'nothing' });
  });
  it('ignores other dates', () => {
    expect(chipSummary(D, [entry({ plan_date: '2026-10-14' })], [ghost('2026-10-14', 'dinner', 'X')])).toEqual({ kind: 'nothing' });
  });
});
