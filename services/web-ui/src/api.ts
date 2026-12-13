import axios, { type AxiosInstance } from 'axios';
import { clearOfflineData } from './offlineData';
import { notifySessionExpired } from './authEvents';
// Every item write tells the side nav and the top bar (they listen for ITEMS_CHANGED_EVENT), as hosted's API does.
import { emitInventoryChanged } from './utils/inventoryEvents';
import type { Item, ShoppingItem, ShopStore, ShoppingActionResult, AuthStatus, User, Location, Category, Recipe, RecipeIntegration, ApiKey, InventoryStats, MealPlanEntry, NewMealEntry, ItemStats, DateEstimate, LastPrice, LineEstimate, ConfirmItem } from './types';

const DEFAULT_API_URL = '';

const tokenMemory: { API_KEY: string | null; SESSION_TOKEN: string | null } = {
  API_KEY: null,
  SESSION_TOKEN: null,
};

try {
  localStorage.removeItem('SESSION_TOKEN');
  localStorage.removeItem('API_KEY');
} catch (e) { /* incognito / storage denied */ }

const storage = {
  getItem: (key: string): string | null => {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  },
  setItem: (key: string, value: string): void => {
    try { localStorage.setItem(key, value); } catch (e) { /* incognito */ }
  },
  removeItem: (key: string): void => {
    try { localStorage.removeItem(key); } catch (e) { /* incognito */ }
  },
};

const getApiBaseUrl = (): string => storage.getItem('API_BASE_URL') || DEFAULT_API_URL;
const getApiKey = (): string | null => tokenMemory.API_KEY;
const getSessionToken = (): string | null => tokenMemory.SESSION_TOKEN;

export const setApiKey = (apiKey: string | null): void => {
  tokenMemory.API_KEY = (apiKey && apiKey.trim()) ? apiKey.trim() : null;
};

export const setSessionToken = (token: string | null): void => {
  tokenMemory.SESSION_TOKEN = (token && token.trim()) ? token.trim() : null;
};

export const removeApiKey = (): void => { tokenMemory.API_KEY = null; };
export const removeSessionToken = (): void => { tokenMemory.SESSION_TOKEN = null; };

export const setApiBaseUrl = (url: string): void => {
  storage.setItem('API_BASE_URL', url.trim().replace(/\/+$/, ''));
};

export const getApiBaseUrlFromStorage = (): string => storage.getItem('API_BASE_URL') || '';
export const removeApiBaseUrl = (): void => { storage.removeItem('API_BASE_URL'); };
export const isServerConfigured = (): boolean => true;

const createApiInstance = (): AxiosInstance => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const apiKey = getApiKey();
  if (apiKey) headers['X-API-Key'] = apiKey;
  const sessionToken = getSessionToken();
  if (sessionToken) headers['Authorization'] = `Bearer ${sessionToken}`;

  const instance = axios.create({
    baseURL: getApiBaseUrl(),
    timeout: 10000,
    headers,
    withCredentials: true,
  });

  instance.interceptors.response.use(
    (response) => response,
    (error) => {
      if (error.response?.status === 401) {
        const hadSession = !!getSessionToken() || !!getApiKey();
        removeApiKey();
        removeSessionToken();
        void clearOfflineData();
        // A session that died mid-use puts the app back on sign-in instead of leaving it on screens that all fail.
        if (hadSession) notifySessionExpired();
      }
      return Promise.reject(error);
    }
  );

  return instance;
};

export const checkAuthStatus = async (): Promise<AuthStatus> => {
  const api = createApiInstance();
  try {
    const response = await api.get<AuthStatus>('/api/auth/status');
    return response.data;
  } catch {
    return { auth_mode: 'unknown', requires_api_key: false };
  }
};

export interface GetItemsResponse {
  items: Item[];
  total: number;
}

/** Server-side filters for the item list (they cover the whole pantry, not one page). */
export interface ItemQuery {
  location?: string | null;
  category?: string | null;
  /** expired | expiring | fresh | none */
  expiry?: string | null;
  search?: string | null;
  /** 'expiry': soonest date first. */
  sort?: string | null;
}

export const getItems = async (
  query: ItemQuery | string | null = null,
  search: string | null = null,
  limit: number | null = null,
  offset = 0,
  signal: AbortSignal | null = null
): Promise<Item[] | GetItemsResponse> => {
  const api = createApiInstance();
  // A bare string is the older form: a location. Ported from pantrypal_premium 6d1214c: src/api/items.ts.
  const q: ItemQuery = typeof query === 'string' ? { location: query } : (query ?? {});
  const params: Record<string, string | number> = {};
  if (q.location) params.location = q.location;
  if (q.category) params.category = q.category;
  if (q.expiry) params.expiry = q.expiry;
  if (q.sort) params.sort = q.sort;
  const effectiveSearch = q.search ?? search;
  if (effectiveSearch) params.search = effectiveSearch;
  if (limit !== null) { params.limit = limit; params.offset = offset; }
  const response = await api.get<Item[] | GetItemsResponse>('/api/items', { params, signal: signal ?? undefined });
  return response.data;
};

export const addItemManual = async (itemData: Partial<Item>): Promise<Item> => {
  const api = createApiInstance();
  const response = await api.post<Item>('/api/items/manual', itemData);
  emitInventoryChanged();
  return response.data;
};

export const createItem = async (itemData: Partial<Item>): Promise<Item> => addItemManual(itemData);

export const updateItem = async (itemId: string | number, updates: Partial<Item>): Promise<Item> => {
  const api = createApiInstance();
  const response = await api.put<Item>(`/api/items/${itemId}`, updates);
  emitInventoryChanged();
  return response.data;
};

export const deleteItem = async (itemId: string | number): Promise<unknown> => {
  const api = createApiInstance();
  const response = await api.delete(`/api/items/${itemId}`);
  emitInventoryChanged();
  return response.data;
};

export const getStats = async (signal?: AbortSignal): Promise<InventoryStats> => {
  const api = createApiInstance();
  const response = await api.get<InventoryStats>('/api/stats', { signal });
  return response.data;
};

export const getLocations = async (): Promise<Location[]> => {
  const api = createApiInstance();
  const response = await api.get<Location[]>('/api/locations');
  return response.data;
};

export const getCategories = async (): Promise<Category[]> => {
  const api = createApiInstance();
  const response = await api.get<Category[]>('/api/categories');
  return response.data;
};

export const createLocation = async (name: string, emoji: string = '📍'): Promise<Location> => {
  const api = createApiInstance();
  const response = await api.post<Location>('/api/locations', { name, emoji });
  return response.data;
};

export const deleteLocation = async (name: string): Promise<void> => {
  const api = createApiInstance();
  await api.delete(`/api/locations/${encodeURIComponent(name)}`);
};

export const createCategory = async (name: string, emoji: string = '📦'): Promise<Category> => {
  const api = createApiInstance();
  const response = await api.post<Category>('/api/categories', { name, emoji });
  return response.data;
};

export const deleteCategory = async (id: number | string): Promise<void> => {
  const api = createApiInstance();
  await api.delete(`/api/categories/${id}`);
};

export const getAuthMode = async (): Promise<string> => {
  const api = createApiInstance();
  try {
    const response = await api.get<{ mode: string }>('/api/auth/mode');
    return response.data.mode || 'none';
  } catch {
    return 'none';
  }
};

export const getCurrentUser = async (): Promise<User> => {
  const api = createApiInstance();
  const response = await api.get<User>('/api/users/me');
  return response.data;
};

export const logout = async (): Promise<void> => {
  const api = createApiInstance();
  try {
    await api.post('/api/auth/logout');
  } catch { /* swallow — clear credentials regardless */ }
  removeApiKey();
  removeSessionToken();
  await clearOfflineData();
};

export const exportItemsCSV = async (): Promise<void> => {
  const api = createApiInstance();
  const response = await api.get('/api/export/csv', { responseType: 'blob' });
  const blob = new Blob([response.data], { type: 'text/csv' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `pantrypal_export_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};

/** A recipe list answer: the list routes all wrap their recipes (`total` on the main list, `count` on the others). */
export interface RecipeListResponse {
  recipes: Recipe[];
  total?: number;
  count?: number;
}

/** GET /api/features: what this server offers (see docs/api-edition.md). */
export interface Features {
  ai_recipes: boolean;
  quota_mode: string;
  recipe_management: boolean;
  url_import: boolean;
  url_import_ai?: boolean;
  community_share?: boolean;
}

export const getFeatures = async (): Promise<Features> => {
  const api = createApiInstance();
  return (await api.get<Features>('/api/features')).data;
};

export const getRecipeIntegration = async (): Promise<RecipeIntegration> => {
  const api = createApiInstance();
  const response = await api.get<RecipeIntegration>('/api/recipes/integration');
  return response.data;
};

export const createRecipeIntegration = async (integrationData: Partial<RecipeIntegration>): Promise<RecipeIntegration> => {
  const api = createApiInstance();
  const response = await api.post<RecipeIntegration>('/api/recipes/integration', integrationData);
  return response.data;
};

export const deleteRecipeIntegration = async (): Promise<unknown> => {
  const api = createApiInstance();
  const response = await api.delete('/api/recipes/integration');
  return response.data;
};

export const importRecipes = async (limit = 500): Promise<{ imported: number; updated: number; failed: number; total_fetched: number }> => {
  const api = createApiInstance();
  const response = await api.post('/api/recipes/import', { limit });
  return response.data;
};

export const getRecipes = async (
  limit = 50,
  offset = 0,
  sortBy = 'match_percentage',
  order = 'desc',
  favoriteOnly = false
): Promise<RecipeListResponse> => {
  const api = createApiInstance();
  const response = await api.get<RecipeListResponse>('/api/recipes/', {
    params: { limit, offset, sort_by: sortBy, order, favorite_only: favoriteOnly },
  });
  return response.data;
};

export const getRecipeSuggestions = async (minMatch = 50, limit = 20): Promise<RecipeListResponse> => {
  const api = createApiInstance();
  const response = await api.get<RecipeListResponse>('/api/recipes/suggestions', { params: { min_match: minMatch, limit } });
  return response.data;
};

export const getExpiringRecipes = async (limit = 10): Promise<RecipeListResponse> => {
  const api = createApiInstance();
  const response = await api.get<RecipeListResponse>('/api/recipes/expiring', { params: { limit } });
  return response.data;
};

export const searchRecipes = async (query: string, limit = 20): Promise<RecipeListResponse> => {
  const api = createApiInstance();
  const response = await api.get<RecipeListResponse>('/api/recipes/search', { params: { q: query, limit } });
  return response.data;
};

export const getFavoriteRecipes = async (): Promise<RecipeListResponse> => {
  const api = createApiInstance();
  const response = await api.get<RecipeListResponse>('/api/recipes/favorites');
  return response.data;
};

export const getRecipe = async (recipeId: string | number): Promise<Recipe> => {
  const api = createApiInstance();
  const response = await api.get<Recipe>(`/api/recipes/${recipeId}`);
  return response.data;
};

export const matchRecipes = async (expiringDays = 7): Promise<unknown> => {
  const api = createApiInstance();
  const response = await api.post('/api/recipes/match', { expiring_days: expiringDays });
  return response.data;
};

export const updateRecipeNotes = async (recipeId: string | number, notes: string): Promise<Recipe> => {
  const api = createApiInstance();
  const response = await api.patch<Recipe>(`/api/recipes/${recipeId}/notes`, { notes });
  return response.data;
};

export const toggleFavorite = async (recipeId: string | number): Promise<Recipe> => {
  const api = createApiInstance();
  const response = await api.post<Recipe>(`/api/recipes/${recipeId}/favorite`);
  return response.data;
};

/** "I cooked it" from cooking mode: counts the cook, and with reduceInventory takes what it used out of the pantry. */
export interface CookResult { times_cooked: number; deducted: unknown[]; failed?: number; pantry_unreachable?: boolean }

export const cookRecipeWithInventory = async (recipeId: string | number, reduceInventory: boolean, servings?: number): Promise<CookResult> => {
  const api = createApiInstance();
  const result = (await api.post<CookResult>(`/api/recipes/${recipeId}/cook`, { reduce_inventory: reduceInventory, ...(servings ? { servings } : {}) })).data;
  if (reduceInventory) emitInventoryChanged();
  return result;
};

export const markCooked = async (recipeId: string | number): Promise<unknown> => {
  const api = createApiInstance();
  const response = await api.post(`/api/recipes/${recipeId}/cooked`);
  return response.data;
};

// ── Recipes by hand (catch-up Task 7) ──────────────────────────────────────────

/** Read a recipe from a web page: a draft to check, not saved (POST /api/recipes saves it). */
export const importRecipeFromUrl = async (url: string): Promise<{ draft: Record<string, unknown>; confirmed: boolean }> => {
  const api = createApiInstance();
  return (await api.post('/api/recipes/import-url', { url }, { timeout: 60000 })).data;
};

export const createRecipe = async (data: Record<string, unknown>): Promise<Recipe> => {
  const api = createApiInstance();
  return (await api.post<Recipe>('/api/recipes', data)).data;
};

export const updateRecipe = async (recipeId: string | number, data: Record<string, unknown>): Promise<Recipe> => {
  const api = createApiInstance();
  return (await api.patch<Recipe>(`/api/recipes/${recipeId}`, data)).data;
};

/** Attach a photo to an already-saved recipe. Failure here must never lose the recipe itself: callers treat it as a
 *  non-blocking warning. */
export const uploadRecipeImage = async (recipeId: string | number, file: File): Promise<{ image_url: string }> => {
  const api = createApiInstance();
  const form = new FormData();
  form.append('file', file);
  return (await api.post(`/api/images/upload/recipe?recipe_id=${encodeURIComponent(String(recipeId))}`, form)).data;
};

/** Save a copy of a recipe for another number of servings. */
export const scaleSaveRecipe = async (recipeId: string | number, servings: number): Promise<Recipe> => {
  const api = createApiInstance();
  return (await api.post<Recipe>(`/api/recipes/${recipeId}/scale-save`, { servings })).data;
};

export const deleteRecipe = async (recipeId: string | number): Promise<unknown> => {
  const api = createApiInstance();
  const response = await api.delete(`/api/recipes/${recipeId}`);
  return response.data;
};

// Ticked items come too: the page shows them in the basket and acts on them (put in the pantry, clear).
// `fresh` skips the offline copy in the service worker (pwa-runtime-caching.js): the live list's rereads must fail when
// there is no signal, or the page would think the server answered.
export const getShoppingList = async (signal: AbortSignal | null = null, fresh = false): Promise<ShoppingItem[]> => {
  const api = createApiInstance();
  const response = await api.get<ShoppingItem[]>('/api/shopping-list', {
    params: { include_checked: true }, signal: signal ?? undefined, ...(fresh ? { headers: { 'X-PP-Fresh': '1' } } : {}),
  });
  return response.data;
};

export const addShoppingItem = async (itemData: Partial<ShoppingItem>): Promise<ShoppingItem> => {
  const api = createApiInstance();
  const response = await api.post<ShoppingItem>('/api/shopping-list', itemData);
  return response.data;
};

export const updateShoppingItem = async (itemId: string | number, updates: Partial<ShoppingItem>): Promise<ShoppingItem> => {
  const api = createApiInstance();
  const response = await api.put<ShoppingItem>(`/api/shopping-list/${itemId}`, updates);
  return response.data;
};

export const deleteShoppingItem = async (itemId: string | number): Promise<void> => {
  const api = createApiInstance();
  await api.delete(`/api/shopping-list/${itemId}`);
};

export const clearCheckedShoppingItems = async (): Promise<unknown> => {
  const api = createApiInstance();
  const response = await api.delete('/api/shopping-list/clear-checked');
  return response.data;
};

export const importCheckedToInventory = async (location?: string): Promise<ShoppingActionResult> => {
  const api = createApiInstance();
  const response = await api.post<ShoppingActionResult>('/api/shopping-list/add-checked-to-inventory', location ? { location } : {});
  emitInventoryChanged();
  return response.data;
};

export const suggestLowStock = async (): Promise<ShoppingActionResult> => {
  const api = createApiInstance();
  const response = await api.post<ShoppingActionResult>('/api/shopping-list/suggest-low-stock');
  return response.data;
};

// ── Stores and aisles ─────────────────────────────────────────────────────────

export interface ShopStoresResponse {
  stores: ShopStore[];
  /** Every aisle key in the default walking order. */
  aisles: string[];
}

export const getShopStores = async (): Promise<ShopStoresResponse> => {
  const api = createApiInstance();
  return (await api.get<ShopStoresResponse>('/api/shopping-stores')).data;
};

export const createShopStore = async (name: string): Promise<ShopStore> => {
  const api = createApiInstance();
  return (await api.post<ShopStore>('/api/shopping-stores', { name })).data;
};

export const updateShopStore = async (id: number, changes: { name?: string; aisle_order?: string[] }): Promise<ShopStore> => {
  const api = createApiInstance();
  return (await api.patch<ShopStore>(`/api/shopping-stores/${id}`, changes)).data;
};

export const deleteShopStore = async (id: number): Promise<void> => {
  const api = createApiInstance();
  await api.delete(`/api/shopping-stores/${id}`);
};

export const getApiKeys = async (): Promise<ApiKey[]> => {
  const api = createApiInstance();
  const response = await api.get<ApiKey[]>('/api/auth/keys');
  return response.data;
};

export const createApiKey = async (name: string, isReadOnly = false): Promise<ApiKey> => {
  const api = createApiInstance();
  const response = await api.post<ApiKey>('/api/auth/keys', { name, is_read_only: isReadOnly });
  return response.data;
};

export const revokeApiKey = async (keyId: string): Promise<void> => {
  const api = createApiInstance();
  await api.post(`/api/auth/keys/${keyId}/revoke`);
};

// ── Meal plan ────────────────────────────────────────────────────────────────

export const getMealPlan = async (start: string, end: string): Promise<MealPlanEntry[]> => {
  const api = createApiInstance();
  const response = await api.get<{ entries: MealPlanEntry[] }>('/api/meal-plan', { params: { start, end } });
  return response.data.entries;
};

export const createMealEntry = async (entry: NewMealEntry): Promise<MealPlanEntry> => {
  const api = createApiInstance();
  return (await api.post<MealPlanEntry>('/api/meal-plan/entries', entry)).data;
};

export const updateMealEntry = async (
  id: string,
  patch: Partial<Pick<MealPlanEntry, 'plan_date' | 'slot' | 'title' | 'servings' | 'notes'>>,
): Promise<MealPlanEntry> => {
  const api = createApiInstance();
  return (await api.patch<MealPlanEntry>(`/api/meal-plan/entries/${id}`, patch)).data;
};

export const deleteMealEntry = async (id: string): Promise<void> => {
  const api = createApiInstance();
  await api.delete(`/api/meal-plan/entries/${id}`);
};

export const markMealCooked = async (id: string): Promise<MealPlanEntry> => {
  const api = createApiInstance();
  return (await api.post<MealPlanEntry>(`/api/meal-plan/entries/${id}/cooked`)).data;
};

export const mealPlanToShoppingList = async (start: string, end: string): Promise<{ added: number; recipes: number }> => {
  const api = createApiInstance();
  return (await api.post('/api/meal-plan/shopping-list', { start, end })).data;
};

/** One-off .ics snapshot. Fetched as a blob so it works with cookie and API-key auth alike. */
export const downloadMealPlanIcs = async (start: string, end: string): Promise<Blob> => {
  const api = createApiInstance();
  return (await api.get('/api/meal-plan/export.ics', { params: { start, end }, responseType: 'blob' })).data;
};

export default { createApiInstance };


/** Fired on window after anything that writes an item, so the side nav and the top bar refresh their counts.
 *  Ported from pantrypal_premium 6d1214c: services/web-ui/src/api/client.ts. */
export const ITEMS_CHANGED_EVENT = 'pantrypal:items-changed';

/** Pantry-wide counts and the location and category facets (GET /api/items/stats). */
export const getItemStats = async (): Promise<ItemStats> => {
  const api = createApiInstance();
  const response = await api.get<ItemStats>('/api/items/stats');
  return response.data;
};


// ── Dates, estimates, prices and the reviewed list (catch-up Task 4). Ported from pantrypal_premium 6d1214c:
//    src/api/items.ts and src/api/receipt.ts (the confirm only; Core reads no receipts). ─────────────────────────

export type DateAction = 'opened' | 'frozen' | 'undo-date';

/** `keep_in_fridge`: the new date is FoodKeeper's time for the fridge, and the item is in the pantry. */
export interface DateChange { item: Item; date_changed: boolean; keep_in_fridge?: boolean }

/** "Opened it", "Moved to the freezer", or undo the last of those. A refusal is a 409 whose detail is the reason code. */
export const changeItemDate = async (itemId: string | number, action: DateAction): Promise<DateChange> => {
  const api = createApiInstance();
  const response = await api.post<DateChange>(`/api/items/${itemId}/${action}`);
  emitInventoryChanged();
  return response.data;
};

/** The last price for an item (by id, then barcode, then name), or null. */
export const getLastPrice = async (q: { item_id?: number | string; name?: string; barcode?: string }): Promise<LastPrice | null> => {
  const api = createApiInstance();
  const response = await api.get<{ price: LastPrice | null }>('/api/prices/last', { params: q });
  return response.data.price;
};

/** A price the person typed for this item. */
export const addTypedPrice = async (itemId: number | string, unitPriceCents: number, store?: string | null): Promise<void> => {
  const api = createApiInstance();
  await api.post(`/api/items/${itemId}/price`, { unit_price_cents: unitPriceCents, quantity: 1, store: store || null });
};

/** USDA FoodKeeper's "about" date for an item being added, or null when we are not sure. */
export const getDateEstimate = async (name: string, category: string, location: string, signal?: AbortSignal): Promise<DateEstimate | null> => {
  const api = createApiInstance();
  const response = await api.get<{ estimate: DateEstimate | null }>('/api/items/date-estimate', { params: { name, category, location }, signal });
  return response.data.estimate;
};

/** The "about" price and date for each line of a typed list. */
export async function estimateLines(lines: { name: string; category?: string; location?: string; barcode?: string }[]):
  Promise<{ lines: LineEstimate[] }> {
  const api = createApiInstance();
  return (await api.post('/api/items/estimates', { lines })).data;
}

/** Save a reviewed list: new lines are added, lines matched to an item top it up. */
export async function confirmReceiptScan(
  items: ConfirmItem[],
  storeName: string | null = null,
): Promise<{ added: number; merged: number; item_ids?: string[] }> {
  const api = createApiInstance();
  const resp = await api.post('/api/inventory/scan-receipt/confirm', { items, store_name: storeName });
  emitInventoryChanged();
  return resp.data;
}


// ── Item pictures and the household's own photo (catch-up Task 5). Ported from pantrypal_premium 6d1214c:
//    src/api/items.ts. ──────────────────────────────────────────────────────────────────────────────────────────

export type PictureReason = 'not_this_item' | 'looks_off';

/** Add or replace the household's photo of an item. */
export const uploadItemPhoto = async (itemId: string | number, file: Blob): Promise<Item> => {
  const api = createApiInstance();
  const form = new FormData();
  form.append('file', file);
  const response = await api.post<Item>(`/api/images/item/${itemId}`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  emitInventoryChanged();
  return response.data;
};

export const removeItemPhoto = async (itemId: string | number): Promise<Item> => {
  const api = createApiInstance();
  const response = await api.delete<Item>(`/api/images/item/${itemId}`);
  emitInventoryChanged();
  return response.data;
};

/** 'Wrong picture': this item shows its category icon from now on. */
export const reportItemPicture = async (itemId: string | number, reason: PictureReason): Promise<Item> => {
  const api = createApiInstance();
  const response = await api.post<Item>(`/api/items/${itemId}/picture-report`, { reason });
  emitInventoryChanged();
  return response.data;
};

export const showItemPictureAgain = async (itemId: string | number): Promise<Item> => {
  const api = createApiInstance();
  const response = await api.delete<Item>(`/api/items/${itemId}/picture-report`);
  emitInventoryChanged();
  return response.data;
};

/** The shipped pantry picture an item with this name would get (the add form's preview), or null. */
export const getPictureKey = async (name: string, foodkeeperId: number | null, signal?: AbortSignal): Promise<string | null> => {
  const api = createApiInstance();
  const params = foodkeeperId != null ? { name, foodkeeper_id: foodkeeperId } : { name };
  const response = await api.get<{ picture_key: string | null }>('/api/items/picture-key', { params, signal });
  return response.data.picture_key ?? null;
};


// ── Keep it longer tips and the check-in (catch-up Task 6). Ported from pantrypal_premium 6d1214c: src/api/{tips,checkin}.ts. ──

/** Keep it longer (2026-12-08): storage tips. Each rests on a page we read; the client gets the source's name and link. */
export type TipPlace = 'fridge' | 'freezer' | 'counter' | 'pantry';
export type TipKind = 'general' | 'produce' | 'dairy' | 'eggs' | 'bakery' | 'leftovers' | 'pantry' | 'dates';

export interface Tip {
  id: string;
  place: TipPlace;
  kind: TipKind;
  title: { en: string; es: string };
  body: { en: string; es: string };
  source: { name: string; url: string };
}

/** FoodKeeper's time where it is kept: [low, high] days, 'no' (not recommended), 'package', or null (no figure). */
export type Span = [number, number] | 'no' | 'package' | null;

export interface ItemTips {
  item_id: number;
  product: { id: number; name: string; sub?: string | null; name_es?: string | null; sub_es?: string | null } | null;
  storage: { pantry: Span; fridge: Span; freezer: Span } | null;
  tips: Tip[];
  /** What Moved to the freezer would do: {days} = the date a tap sets; {no} = not recommended; null = no line. */
  freeze: { days: number } | { no: true } | null;
  source: string | null;
}

/** The one line for an Expiring soon card. */
export type QuickTip = { kind: 'freeze'; days: number } | { kind: 'no_freeze' } | { kind: 'tip'; tip: Tip };

export interface MyTip {
  item_id: number;
  name: string;
  expiry_date: string;
  quick: QuickTip;
}

export const getAllTips = async (): Promise<Tip[]> =>
  (await createApiInstance().get<{ tips: Tip[] }>('/api/tips')).data.tips;

export const getItemTips = async (itemId: number | string): Promise<ItemTips> =>
  (await createApiInstance().get<ItemTips>(`/api/tips/items/${itemId}`)).data;

export const getQuickTips = async (ids: Array<number | string>): Promise<Record<string, QuickTip>> =>
  ids.length ? (await createApiInstance().get<{ items: Record<string, QuickTip> }>('/api/tips/quick', { params: { ids: ids.join(',') } })).data.items : {};

export const getMyTips = async (limit = 3): Promise<MyTip[]> =>
  (await createApiInstance().get<{ items: MyTip[] }>('/api/tips/mine', { params: { limit } })).data.items;


/** One item waiting for a check-in (research wave 1, roadmap 5b): past its date, not kept or skipped this week. */
export interface CheckinItem {
  id: number;
  name: string;
  brand?: string | null;
  quantity?: number | null;
  unit?: string | null;
  location?: string | null;
  category?: string | null;
  image_url?: string | null;
  /** The shipped pantry picture for this item, when there is one (same as the inventory card). */
  picture_key?: string | null;
  expiry_date: string | null;
  days_past: number | null;
  /** Research wave 4 (5f): a use-by item is never "still good" (the server refuses it too). */
  date_kind?: 'best_before' | 'use_by' | null;
}

/**
 * The pantry's "used in time" week (research wave 2, roadmap 5e). Counts only, no prices yet. `used` is the headline
 * (check-in "used"/"some of each" plus what cooking from the plan took out); `lost` is shown second and smaller;
 * `base` is everything the week is made of. `enabled` is the person's own switch.
 */
export interface CheckinWeek {
  week_start: string;
  used: number;
  used_checkin: number;
  cooked: number;
  lost: number;
  base: number;
  enabled: boolean;
  /** Always empty on Core: the week is household totals only. */
  people?: Array<{ name: string; used: number }>;
}

export const getCheckinWeek = async (): Promise<CheckinWeek> => {
  const api = createApiInstance();
  return (await api.get<CheckinWeek>('/api/checkin/week')).data;
};

export type CheckinOutcome = 'used' | 'tossed' | 'some' | 'kept' | 'skipped';

export const getCheckin = async (): Promise<{ count: number; items: CheckinItem[] }> => {
  const api = createApiInstance();
  const response = await api.get<{ count: number; items: CheckinItem[] }>('/api/checkin');
  return response.data;
};

/** Record one answer. Used, tossed and "some of each" take the item out of the pantry; "kept" may move its date. */
export const answerCheckin = async (itemId: number, outcome: CheckinOutcome, newExpiry?: string): Promise<unknown> => {
  const api = createApiInstance();
  const response = await api.post(`/api/checkin/${itemId}`, { outcome, ...(newExpiry ? { new_expiry: newExpiry } : {}) });
  if (outcome !== 'skipped') emitInventoryChanged();
  return response.data;
};
