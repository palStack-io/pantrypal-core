export interface Recipe {
  id: string | number;
  name: string;
  description?: string | null;
  prep_time?: number | null;
  cook_time?: number | null;
  difficulty?: string | null;
  cuisine?: string | null;
  tags?: string[] | null;
  match_percentage?: number;
  expiring_ingredient_count?: number;
  missing_ingredient_count?: number;
  available_ingredients?: (string | Record<string, unknown>)[];
  missing_ingredients?: (string | Record<string, unknown>)[];
  expiring_ingredients?: (string | Record<string, unknown>)[];
  ingredient_matches?: IngredientMatch[];
  ignored_ingredient_count?: number;
  weighted_available?: number;
  weighted_total?: number;
  ingredients?: (string | Record<string, unknown>)[];
  instructions?: (string | Record<string, unknown>)[];
  favorite?: boolean;
  total_time?: number;
  servings?: number;
  source?: string;
  external_provider?: string | null;
  system_recipe?: boolean;
  times_cooked?: number;
  last_cooked?: string | null;
  notes?: string;
  external_url?: string | null;
  author?: string | null;
  site_name?: string | null;
  image_url?: string | null;
}

export type IngredientStatus = 'available' | 'partial' | 'substitute' | 'missing' | 'ignored';

export interface IngredientMatch {
  name?: string;
  canonical_name?: string;
  quantity?: number | null;
  unit?: string | null;
  status?: IngredientStatus;
  reason?: string | null;
  score?: number;
  weight?: number;
  pantry_item_id?: string | number | null;
  pantry_item_name?: string | null;
  pantry_item_category?: string | null;
  expiry_date?: string | null;
}
