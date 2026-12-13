/**
 * The allergens and diets the meal planner can check by ingredient name (the server's keyword lists in
 * services/api-gateway/app/services/restrictions.py). Offered by Settings and the tour; anything else would be a
 * promise the planner cannot keep.
 */
export const ALLERGEN_CHOICES: [string, string][] = [
  ['nuts', 'Nuts'], ['peanuts', 'Peanuts'], ['tree nuts', 'Tree nuts'], ['dairy', 'Dairy'], ['eggs', 'Eggs'],
  ['gluten', 'Gluten'], ['wheat', 'Wheat'], ['soy', 'Soy'], ['fish', 'Fish'], ['shellfish', 'Shellfish'],
];

export const DIET_CHOICES: [string, string][] = [
  ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan'], ['pescatarian', 'Pescatarian'], ['gluten-free', 'Gluten-free'],
  ['dairy-free', 'Dairy-free'],
];
