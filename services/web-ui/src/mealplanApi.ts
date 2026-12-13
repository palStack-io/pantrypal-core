// The meal plan's calls and types (catch-up Task 12; ported from pantrypal_premium 6d1214c without AI fill or the
// live calendar feed: Core offers the one-off download).
import { createApiInstance } from './api';
import { emitInventoryChanged } from './utils/inventoryEvents';

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const MEAL_SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export type MealSource = 'manual' | 'suggested';

/** Dates are plain YYYY-MM-DD strings with no time zone; parse with parseLocalDate. */
export interface MealPlanEntry {
  id: string;
  plan_date: string;
  slot: MealSlot;
  recipe_id: string | null;
  title: string;
  servings: number | null;
  notes: string | null;
  source: MealSource;
  cooked_at: string | null;
  image_url: string | null;
  total_time: number | null;
  /** The id of the meal these are the leftovers of, if this entry is leftovers. */
  leftover_of?: string | null;
  /** An if-then cue ("after work") and ONE reminder time (HH:MM) on the plan date. */
  cue?: string | null;
  remind_time?: string | null;
}

export interface MealReason {
  item: string;
  expires_on: string;
}

/** A recipe that could fill a slot instead of the first pick. (`community_id` is always null in Core: it has no
 *  community library; the field keeps the shape hosted's app reads.) */
export interface MealAlternative {
  recipe_id: string | null;
  community_id: string | null;
  from_community: boolean;
  title: string;
  servings: number | null;
  reasons: MealReason[];
}

export interface SuggestedEntry extends MealAlternative {
  plan_date: string;
  slot: MealSlot;
  source: 'suggested';
  alternatives: MealAlternative[];
}

export interface PlanGap {
  plan_date: string;
  slot: MealSlot;
  alternatives?: MealAlternative[];
}

export type PlanKey = 'use_it_up' | 'balanced' | 'quick';

export interface SuggestedPlan {
  key: PlanKey;
  title: string;
  summary: string;
  entries: SuggestedEntry[];
  gaps: PlanGap[];
  saves: MealReason[];
  saved_count: number;
}

export interface NewMealEntry {
  plan_date: string;
  slot: MealSlot;
  recipe_id?: string | null;
  title?: string;
  servings?: number | null;
  notes?: string | null;
  source?: 'manual' | 'suggested';
}

export type MealTimes = Record<MealSlot, string>;

export const getMealPlan = async (start: string, end: string): Promise<MealPlanEntry[]> => {
  const api = createApiInstance();
  const response = await api.get<{ entries: MealPlanEntry[] }>('/api/meal-plan', { params: { start, end } });
  return response.data.entries;
};

export const createMealEntry = async (entry: NewMealEntry): Promise<MealPlanEntry> => {
  const api = createApiInstance();
  return (await api.post<MealPlanEntry>('/api/meal-plan/entries', entry)).data;
};

/** All-or-nothing on the server: one bad entry rejects the whole batch. */
export const createMealEntriesBulk = async (entries: NewMealEntry[]): Promise<MealPlanEntry[]> => {
  const api = createApiInstance();
  return (await api.post<{ entries: MealPlanEntry[] }>('/api/meal-plan/entries/bulk', { entries })).data.entries;
};

export const updateMealEntry = async (
  id: string,
  patch: Partial<Pick<MealPlanEntry, 'plan_date' | 'slot' | 'title' | 'servings' | 'notes' | 'cue' | 'remind_time'>>,
): Promise<MealPlanEntry> => {
  const api = createApiInstance();
  return (await api.patch<MealPlanEntry>(`/api/meal-plan/entries/${id}`, patch)).data;
};

/** Plans the leftovers of a meal (default: next day's lunch). 409 if they already exist, 422 if it is leftovers itself. */
export const planLeftovers = async (id: string, body: { plan_date?: string; slot?: MealSlot; title?: string } = {}): Promise<MealPlanEntry> => {
  const api = createApiInstance();
  return (await api.post<MealPlanEntry>(`/api/meal-plan/entries/${id}/leftovers`, body)).data;
};

export const deleteMealEntry = async (id: string): Promise<void> => {
  const api = createApiInstance();
  await api.delete(`/api/meal-plan/entries/${id}`);
};

/** `deducted`: what cooking took out of the pantry (each counts as used in time this week). */
export type CookedEntry = MealPlanEntry & { deducted?: Array<{ item_id: number; name?: string }>; failed?: number; pantry_unreachable?: boolean };

export const markMealCooked = async (id: string, reduceInventory = false): Promise<CookedEntry> => {
  const api = createApiInstance();
  const out = (await api.post<CookedEntry>(`/api/meal-plan/entries/${id}/cooked`, { reduce_inventory: reduceInventory })).data;
  if (reduceInventory) emitInventoryChanged();   // the pantry views and counts refresh
  return out;
};

/** Ranks the household's own recipes. Persists nothing and calls no model. */
export const suggestMealPlans = async (start: string, days: number, slots: MealSlot[]): Promise<SuggestedPlan[]> => {
  const api = createApiInstance();
  return (await api.post<{ plans: SuggestedPlan[] }>('/api/meal-plan/suggestions', { start, days, slots })).data.plans;
};

export const getMealTimes = async (): Promise<MealTimes> => {
  const api = createApiInstance();
  return (await api.get<{ times: MealTimes }>('/api/meal-plan/times')).data.times;
};

/** Anyone in the household; the server answers 422 to a bad time. */
export const setMealTimes = async (times: Partial<MealTimes>): Promise<MealTimes> => {
  const api = createApiInstance();
  return (await api.put<{ times: MealTimes }>('/api/meal-plan/times', { times })).data.times;
};

export const mealPlanToShoppingList = async (start: string, end: string): Promise<{ added: number; recipes: number; already_on_list?: number; failed?: number }> => {
  const api = createApiInstance();
  return (await api.post('/api/meal-plan/shopping-list', { start, end })).data;
};

/** One-off .ics snapshot. Fetched as a blob so it works with cookie and API-key auth alike. */
export const downloadMealPlanIcs = async (start: string, end: string): Promise<Blob> => {
  const api = createApiInstance();
  return (await api.get('/api/meal-plan/export.ics', { params: { start, end }, responseType: 'blob' })).data;
};
