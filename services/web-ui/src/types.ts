// Shared domain types for PantryPal web UI

export interface Item {
  id: string | number;
  /** Client-side key while an add is in flight. */
  _key?: string;
  /** When a just-added card should land (motion). */
  _landAt?: number;
  name: string;
  barcode?: string | null;
  brand?: string | null;
  quantity: number;
  location?: string | null;
  category?: string | null;
  expiry_date?: string | null;
  notes?: string | null;
  /** When it was added (the inventory service's field). */
  added_date?: string;
  created_at?: string;
  image_url?: string | null;
  manually_added?: boolean;
  qr_label_generated?: boolean;
  unit?: string | null;
  package_quantity?: number | null;
  package_unit?: string | null;
  /** The dated kind and where the date came from (item dates arrive with the item page). */
  date_kind?: DateKind | null;
  date_source?: string | null;
  foodkeeper_id?: number | null;
  opened_on?: string | null;
  frozen_on?: string | null;
  undo_action?: 'opened' | 'frozen' | null;
  /** The item picture's key; null until item pictures arrive (the card draws the category icon). */
  picture_key?: string | null;
  picture_hidden?: boolean | null;
}

export type DateKind = 'best_before' | 'use_by';

export interface ShoppingItem {
  id: string | number;
  name: string;
  quantity?: number;
  checked: boolean;
  category?: string | null;
  brand?: string | null;
  notes?: string | null;
  inventory_item_id?: number | null;
  created_at?: string;
  /** Store aisles: the store it is bought at (null = any store) and the aisle to show. */
  store_id?: number | null;
  aisle?: string;
  /** True when the household chose the aisle; false when the server guessed it from the name. */
  aisle_set?: boolean;
  /** Offline adds: the browser's id for the item; the server returns the same row if it comes twice. */
  client_id?: string | null;
}

export interface ShopStore {
  id: number;
  name: string;
  /** Every aisle key, in this store's walking order. */
  aisle_order: string[];
}

export interface ShoppingActionResult {
  message?: string;
  added_count?: number;
}

export interface User {
  id: string;
  email: string;
  display_name?: string;
  full_name?: string;
  username?: string;
  is_admin?: boolean;
  email_verified?: boolean;
  created_at?: string;
}

export interface AuthStatus {
  auth_mode: string;
  requires_api_key: boolean;
  authenticated?: boolean;
  user?: User;
}

export interface Location {
  id?: string | number;
  name: string;
  emoji?: string;
}

export interface Category {
  id?: string | number;
  name: string;
  emoji?: string;
}

export interface LocationOption {
  name: string;
  emoji: string;
}

export interface CategoryOption {
  id?: number;
  name: string;
  emoji: string;
  user_defined?: boolean;
}

export interface ApiKey {
  id: string;
  name: string;
  key?: string;
  is_read_only: boolean;
  created_at?: string;
  last_used?: string | null;
}

export interface RecipeIntegration {
  id: string | number;
  provider: 'mealie' | 'tandoor';
  base_url: string;
  is_active: boolean;
  created_at?: string;
}

export interface Recipe {
  id: string | number;
  name: string;
  description?: string | null;
  image_url?: string | null;
  match_percentage?: number;
  is_favorite?: boolean;
  source_url?: string | null;
  provider?: string;
}

export type ExpiryStatus = 'none' | 'good' | 'warning' | 'critical' | 'expired';

export type ToastType = 'info' | 'success' | 'error' | 'warning';

export interface ToastMessage {
  message: string;
  type: ToastType;
  duration?: number;
  action?: { label: string; onClick: () => void };
}

export interface ValidationResult {
  isValid: boolean;
  error: string | null;
  warning?: string;
  cleaned?: string;
  value?: number;
}

export interface ItemValidationResult {
  isValid: boolean;
  errors: Record<string, string>;
  warnings: Record<string, string>;
}

/** One row of the sidebar's Locations / Categories lists. */
export interface StatFacet {
  name: string;
  count: number;
}

/**
 * The shape of GET /api/stats. Computed server-side over EVERY item, which is
 * the point: deriving these in the client meant deriving them from one
 * 50-item page.
 *
 * `expiring_soon + expired + fresh + no_date === total_items`.
 */
export interface InventoryStats {
  total_items: number;
  total_quantity: number;
  expiring_soon: number;
  expired: number;
  fresh: number;
  no_date: number;
  locations_count: number;
  categories_count: number;
  manually_added_count: number;
  locations: StatFacet[];
  categories: StatFacet[];
}

export interface Stats {
  totalItems: number;
  expiringSoon: number;
  expired: number;
  locations: number;
  categories: number;
}

// ── Meal plan ────────────────────────────────────────────────────────────────

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

/** Dates are plain YYYY-MM-DD strings with no time zone; parse with parseLocalDate. */
export interface MealPlanEntry {
  id: string;
  plan_date: string;
  slot: MealSlot;
  recipe_id: string | null;
  title: string;
  servings: number | null;
  notes: string | null;
  source: string;
  cooked_at: string | null;
  image_url: string | null;
  total_time: number | null;
}

export interface NewMealEntry {
  plan_date: string;
  slot: MealSlot;
  recipe_id?: string | null;
  title?: string;
  servings?: number | null;
  notes?: string | null;
}


/** One row of a facet: a location or category name and how many items carry it. */
export interface ItemFacet {
  name: string;
  count: number;
}

/** GET /api/items/stats: pantry-wide counts (ported from pantrypal_premium 6d1214c: src/types/api.ts). */
export interface ItemStats {
  total: number;
  expiring_soon: number;
  expired: number;
  fresh: number;
  no_date: number;
  total_quantity: number;
  /** How many were typed in rather than scanned. */
  manually_added?: number;
  locations: ItemFacet[];
  categories: ItemFacet[];
}


/** USDA FoodKeeper's "about" date for an item (GET /api/items/date-estimate). Ported from pantrypal_premium 6d1214c. */
export interface DateEstimate {
  product: { id: number; name: string; sub?: string | null; name_es?: string | null; sub_es?: string | null };
  place: 'pantry' | 'fridge' | 'freezer';
  days?: [number, number];
  package?: boolean;
  expiry_date?: string | null;
  source?: string;
}

/** What was paid last time (GET /api/prices/last). */
export interface LastPrice {
  unit_price_cents: number;
  quantity: number;
  line_total_cents?: number | null;
  currency: string;
  store?: string | null;
  source: 'receipt' | 'typed';
  bought_on: string;
}

/** One line's "about" price and date (POST /api/items/estimates). Core has no shared pool or US-average prices. */
export interface LineEstimate {
  price: { cents: number; unit: string | null; source: 'receipt' | 'yours'; as_of: string } | null;
  date: { expiry_date: string | null; source: 'foodkeeper' | 'receipt' | 'category' | 'package'; rough: boolean; foodkeeper_id: number | null } | null;
  /** The category and place the estimate assumed (typed lines): shown and saved with the line. */
  category?: string;
  location?: string;
}

/** One reviewed line to save (POST /api/inventory/scan-receipt/confirm). */
export interface ConfirmItem {
  name: string;
  brand: string | null;
  category: string;
  quantity: number;
  unit?: string | null;
  package_quantity?: number | null;
  package_unit?: string | null;
  expiry_date: string | null;
  location?: string;
  action: 'add' | 'merge';
  merge_target_id?: number | null;
  line_total_cents?: number | null;
  price_quantity?: number | null;
  price_source?: 'receipt' | 'typed' | null;
  date_source?: 'estimate' | 'typed' | null;
  date_kind?: 'best_before' | 'use_by' | null;
  foodkeeper_id?: number | null;
  barcode?: string | null;
}

/** One line on the review list before it is saved (typed list, barcode run). */
export interface ScannedItem {
  name: string;
  brand: string | null;
  category: string;
  quantity: number;
  unit?: string | null;
  package_quantity?: number | null;
  package_unit?: string | null;
  expiry_date: string | null;
  duplicate_of: number | null;
  line_total_cents?: number | null;
  price_quantity?: number | null;
  price_source?: 'receipt' | 'typed' | null;
  location?: string | null;
  estimate?: LineEstimate | null;
  date_source?: 'estimate' | 'typed' | null;
  date_kind?: 'best_before' | 'use_by' | null;
  foodkeeper_id?: number | null;
  barcode?: string | null;
}
