import { MEAL_SLOTS, type MealAlternative, type MealPlanEntry, type MealSlot, type PlanGap, type SuggestedPlan } from '../mealplanApi';
import { toLocalISODate } from './dateUtils';

export type PlannerView = 'week' | 'month';

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Weeks start on Monday, matching the planner mockups. */
export function startOfWeek(d: Date): Date {
  const offset = (d.getDay() + 6) % 7; // Mon=0 ... Sun=6
  return addDays(d, -offset);
}

export function weekDays(anchor: Date): Date[] {
  const start = startOfWeek(anchor);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Whole weeks covering the month: from the Monday on/before the 1st to the Sunday on/after the last. */
export function monthGrid(anchor: Date): Date[] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const start = startOfWeek(first);
  const end = addDays(startOfWeek(last), 6);
  const days: Date[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return days;
}

/** The inclusive ISO range the server is asked for. A month asks for the whole grid so spill-over days show too. */
export function rangeFor(view: PlannerView, anchor: Date): { start: string; end: string } {
  const days = view === 'week' ? weekDays(anchor) : monthGrid(anchor);
  return { start: toLocalISODate(days[0]), end: toLocalISODate(days[days.length - 1]) };
}

export function shiftAnchor(view: PlannerView, anchor: Date, direction: 1 | -1): Date {
  if (view === 'week') return addDays(anchor, 7 * direction);
  return new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1);
}

const SLOT_RANK: Record<string, number> = Object.fromEntries(MEAL_SLOTS.map((s, i) => [s, i]));

/** Entries by day, each day ordered breakfast -> snack. */
export function groupByDate(entries: MealPlanEntry[]): Record<string, MealPlanEntry[]> {
  const out: Record<string, MealPlanEntry[]> = {};
  for (const e of entries) (out[e.plan_date] ??= []).push(e);
  for (const day of Object.values(out)) day.sort((a, b) => (SLOT_RANK[a.slot] ?? 9) - (SLOT_RANK[b.slot] ?? 9));
  return out;
}

/** The day to show: the one asked for, else today, else the first day of the week. */
export function pickOpenDay(weekIsos: string[], requested: string | null, todayIso: string): string {
  if (requested && weekIsos.includes(requested)) return requested;
  if (weekIsos.includes(todayIso)) return todayIso;
  return weekIsos[0];
}

export type ChipSummary =
  | { kind: 'dinner'; title: string; extra: number; idea: boolean; cooked: boolean }
  | { kind: 'meals'; count: number }
  | { kind: 'nothing' };

/** What a week-strip chip says about a day: its dinner if it has one (or an idea for one), else how many meals. */
export function chipSummary(iso: string, entries: MealPlanEntry[], ghosts: Ghost[]): ChipSummary {
  const day = entries.filter((e) => e.plan_date === iso);
  const dinners = day.filter((e) => e.slot === 'dinner');
  if (dinners.length > 0) {
    return { kind: 'dinner', title: dinners[0].title, extra: dinners.length - 1, idea: false, cooked: !!dinners[0].cooked_at };
  }
  const dayGhosts = ghosts.filter((g) => g.plan_date === iso);
  const dinnerGhost = dayGhosts.find((g) => g.slot === 'dinner');
  if (dinnerGhost) return { kind: 'dinner', title: ghostCurrent(dinnerGhost).title, extra: 0, idea: true, cooked: false };
  const count = day.length + dayGhosts.length;
  return count > 0 ? { kind: 'meals', count } : { kind: 'nothing' };
}

/** Google's "add by URL" takes the webcal link as `cid`; it subscribes rather than imports. */
export const googleSubscribeUrl = (webcal: string) =>
  `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;

// ── Ghost suggestions ─────────────────────────────────────────────────────────
// A ghost is a suggestion shown on the board but NOT saved. It lives in client state until the person
// keeps it. `candidates[0]` is the server's pick; the rest are its ranked alternatives, so "Swap" cycles
// through them without another request.

export type Candidate = MealAlternative;

export interface Ghost {
  key: string;
  plan_date: string;
  slot: MealSlot;
  candidates: Candidate[];
  index: number;
}

export const slotKey = (date: string, slot: MealSlot) => `${date}|${slot}`;

export const ghostCurrent = (g: Ghost): Candidate => g.candidates[g.index];

/** The plan's picks for slots that are still empty. A slot that already holds a meal never gets a ghost. */
export function ghostsFromPlan(plan: SuggestedPlan, entries: MealPlanEntry[]): Ghost[] {
  const taken = new Set(entries.map((e) => slotKey(e.plan_date, e.slot)));
  return plan.entries
    .filter((e) => !taken.has(slotKey(e.plan_date, e.slot)))
    .map((e) => {
      const { alternatives, plan_date, slot, source: _source, ...pick } = e;
      void _source;
      return {
        key: slotKey(plan_date, slot),
        plan_date,
        slot,
        candidates: [pick as Candidate, ...(alternatives ?? [])],
        index: 0,
      };
    });
}

/** Gaps (slots nothing fits) that are still empty on the board. */
export function openGaps(plan: SuggestedPlan, entries: MealPlanEntry[]): PlanGap[] {
  const taken = new Set(entries.map((e) => slotKey(e.plan_date, e.slot)));
  return plan.gaps.filter((g) => !taken.has(slotKey(g.plan_date, g.slot)));
}

export function swapGhost(ghosts: Ghost[], key: string): Ghost[] {
  return ghosts.map((g) => (g.key === key && g.candidates.length > 1 ? { ...g, index: (g.index + 1) % g.candidates.length } : g));
}

export const removeGhost = (ghosts: Ghost[], key: string): Ghost[] => ghosts.filter((g) => g.key !== key);

/** The server's own checks for what a kept ghost becomes: always a plain entry, never a ghost-only field. */
export function ghostToEntry(g: Ghost, recipeId: string | null) {
  const c = ghostCurrent(g);
  return {
    plan_date: g.plan_date,
    slot: g.slot,
    recipe_id: recipeId ?? c.recipe_id,
    title: c.title,
    servings: c.servings,
    source: 'suggested' as const,
  };
}

// ── Drag and drop payloads ────────────────────────────────────────────────────

export const DRAG_TYPE = 'application/x-pantrypal-meal';

/** What can be dragged onto a day: a meal already on the board, or a recipe idea from the Use first rail. */
export type DragPayload =
  | { kind: 'entry'; id: string }
  | { kind: 'recipe'; recipe_id: string; title: string; servings: number | null };

export const encodeDrag = (p: DragPayload) => JSON.stringify(p);

export function decodeDrag(raw: string | undefined | null): DragPayload | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw);
    if (p?.kind === 'entry' && typeof p.id === 'string') return p;
    if (p?.kind === 'recipe' && typeof p.recipe_id === 'string' && typeof p.title === 'string') return p;
  } catch { /* not ours */ }
  return null;
}
