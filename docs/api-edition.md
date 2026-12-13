# The API edition promise (`api_version` 1)

pantryPal's phone app is one app for every server, hosted or self-hosted. It reads two answers to decide what to show:

- `GET /api/auth/status` includes `"server_edition": "core"` and `"api_version": 1`.
- `GET /api/features` lists what this server offers. It follows the server's sign-in rules like any other read:
  a session or API key, nothing when `AUTH_MODE=none`, and only an API key when `AUTH_MODE=api_key_only`. On Core:

  | Key | Core | Meaning |
  |---|---|---|
  | `ai_recipes` | `false` | AI recipe ideas (hosted only) |
  | `quota_mode` | `"blocked"` | No AI quota on Core |
  | `ai_generations_remaining`, `quota_limit` | `0` | No AI quota on Core |
  | `quota_contact` | `null` | Hosted plan contact |
  | `recipe_management` | `true` | Make and edit recipes by hand |
  | `url_import` | `true` | Import a recipe from a link (the built-in parser; no AI) |
  | `url_import_ai` | `false` | AI fallback for links the parser can't read (hosted only) |
  | `community_share` | `false` | Sharing recipes beyond your household (hosted only) |

  The keys match hosted pantryPal's, so the same app code reads both.

## What `api_version` 1 promises

Every endpoint below keeps working, with the same path, method and response shape, for as long as this server says
`api_version: 1`.

- **A new endpoint the phone app needs** raises the version (`2`), so the app can tell an older server apart.
  Until the first phone release that reads `api_version`, new endpoints are added to the list below and the version
  stays `1`.
- **Removing or changing an endpoint** is a breaking change. It only happens with a new version and a note in the
  CHANGELOG.

## Endpoints Core serves (`api_version` 1)

`POST /api/inventory/scan-receipt/confirm` keeps hosted's path because the phone app's typed list and barcode run
call it, and so does the web app's "Type a list". On Core it saves a list the person has reviewed. Core reads no
receipts.

| Method | Path |
|---|---|
| `GET` | `/api/admin/stats` |
| `GET` | `/api/admin/users` |
| `POST` | `/api/admin/users` |
| `DELETE` | `/api/admin/users/{user_id}` |
| `GET` | `/api/admin/users/{user_id}` |
| `PATCH` | `/api/admin/users/{user_id}` |
| `POST` | `/api/admin/users/{user_id}/resend-invite` |
| `POST` | `/api/admin/users/{user_id}/reset-password` |
| `POST` | `/api/auth/change-password` |
| `POST` | `/api/auth/forgot-password` |
| `GET` | `/api/auth/keys` |
| `POST` | `/api/auth/keys` |
| `DELETE` | `/api/auth/keys/{key_id}` |
| `POST` | `/api/auth/keys/{key_id}/revoke` |
| `POST` | `/api/auth/passkey/options` |
| `GET` | `/api/auth/passkey/status` |
| `POST` | `/api/auth/passkey/verify` |
| `POST` | `/api/auth/login` |
| `POST` | `/api/auth/logout` |
| `GET` | `/api/auth/me` |
| `POST` | `/api/auth/oidc` |
| `GET` | `/api/auth/oidc/callback` |
| `GET` | `/api/auth/oidc/login` |
| `POST` | `/api/auth/onboarding-done` |
| `POST` | `/api/auth/register` |
| `POST` | `/api/auth/resend-verification` |
| `POST` | `/api/auth/reset-password` |
| `GET` | `/api/auth/status` |
| `POST` | `/api/auth/verify-email` |
| `GET` | `/api/categories` |
| `POST` | `/api/categories` |
| `DELETE` | `/api/categories/{category_id}` |
| `GET` | `/api/category-overrides` |
| `POST` | `/api/category-overrides` |
| `GET` | `/api/checkin` |
| `POST` | `/api/checkin/cooked/{item_id}` |
| `GET` | `/api/checkin/week` |
| `POST` | `/api/checkin/{item_id}` |
| `GET` | `/api/export/csv` |
| `GET` | `/api/features` |
| `GET` | `/api/homeassistant/shopping-list` |
| `POST` | `/api/homeassistant/shopping-list/clear-items` |
| `POST` | `/api/homeassistant/shopping-list/item` |
| `DELETE` | `/api/homeassistant/shopping-list/item/{item_id}` |
| `POST` | `/api/homeassistant/shopping-list/item/{item_id}` |
| `DELETE` | `/api/images/custom/{item_id}` |
| `GET` | `/api/images/custom/{item_id}` |
| `GET` | `/api/images/file/{bucket_name}/{object_path:path}` |
| `DELETE` | `/api/images/item/{item_id}` |
| `GET` | `/api/images/item/{item_id}` |
| `POST` | `/api/images/item/{item_id}` |
| `GET` | `/api/images/product/{barcode}` |
| `DELETE` | `/api/images/recipe/{recipe_id}` |
| `GET` | `/api/images/recipe/{recipe_id}` |
| `GET` | `/api/images/recipe/{recipe_id}/view` |
| `POST` | `/api/images/upload/custom` |
| `POST` | `/api/images/upload/recipe` |
| `POST` | `/api/inventory/scan-receipt/confirm` |
| `GET` | `/api/items` |
| `POST` | `/api/items` |
| `GET` | `/api/items/date-estimate` |
| `POST` | `/api/items/estimates` |
| `POST` | `/api/items/manual` |
| `GET` | `/api/items/picture-key` |
| `GET` | `/api/items/stats` |
| `DELETE` | `/api/items/{item_id}` |
| `GET` | `/api/items/{item_id}` |
| `PUT` | `/api/items/{item_id}` |
| `POST` | `/api/items/{item_id}/frozen` |
| `POST` | `/api/items/{item_id}/opened` |
| `DELETE` | `/api/items/{item_id}/picture-report` |
| `POST` | `/api/items/{item_id}/picture-report` |
| `POST` | `/api/items/{item_id}/price` |
| `POST` | `/api/items/{item_id}/undo-date` |
| `GET` | `/api/locations` |
| `POST` | `/api/locations` |
| `DELETE` | `/api/locations/{location_name}` |
| `GET` | `/api/lookup/{barcode}` |
| `GET` | `/api/meal-plan` |
| `POST` | `/api/meal-plan/entries` |
| `POST` | `/api/meal-plan/entries/bulk` |
| `DELETE` | `/api/meal-plan/entries/{entry_id}` |
| `PATCH` | `/api/meal-plan/entries/{entry_id}` |
| `POST` | `/api/meal-plan/entries/{entry_id}/cooked` |
| `POST` | `/api/meal-plan/entries/{entry_id}/leftovers` |
| `GET` | `/api/meal-plan/export.ics` |
| `POST` | `/api/meal-plan/suggestions` |
| `GET` | `/api/meal-plan/times` |
| `PUT` | `/api/meal-plan/times` |
| `POST` | `/api/meal-plan/shopping-list` |
| `GET` | `/api/notifications/preferences` |
| `POST` | `/api/notifications/preferences` |
| `GET` | `/api/prices/by-store` |
| `GET` | `/api/prices/last` |
| `GET` | `/api/passkeys` |
| `POST` | `/api/passkeys/register/options` |
| `POST` | `/api/passkeys/register/verify` |
| `DELETE` | `/api/passkeys/{passkey_id}` |
| `PUT` | `/api/passkeys/{passkey_id}` |
| `POST` | `/api/recipes` |
| `GET` | `/api/recipes/` |
| `GET` | `/api/recipes/expiring` |
| `GET` | `/api/recipes/favorites` |
| `POST` | `/api/recipes/import-url` |
| `POST` | `/api/recipes/import` |
| `DELETE` | `/api/recipes/integration` |
| `GET` | `/api/recipes/integration` |
| `POST` | `/api/recipes/integration` |
| `POST` | `/api/recipes/match` |
| `GET` | `/api/recipes/search` |
| `GET` | `/api/recipes/suggestions` |
| `DELETE` | `/api/recipes/{recipe_id}` |
| `POST` | `/api/recipes/{recipe_id}/add-to-shopping-list` |
| `GET` | `/api/recipes/{recipe_id}` |
| `PATCH` | `/api/recipes/{recipe_id}` |
| `POST` | `/api/recipes/{recipe_id}/cook` |
| `POST` | `/api/recipes/{recipe_id}/cooked` |
| `POST` | `/api/recipes/{recipe_id}/favorite` |
| `POST` | `/api/recipes/{recipe_id}/scale-save` |
| `PATCH` | `/api/recipes/{recipe_id}/notes` |
| `GET` | `/api/recipes/{recipe_id}/shopping-gaps` |
| `GET` | `/api/shopping-list` |
| `POST` | `/api/shopping-list` |
| `POST` | `/api/shopping-list/add-checked-to-inventory` |
| `DELETE` | `/api/shopping-list/clear-checked` |
| `POST` | `/api/shopping-list/from-inventory/{inventory_id}` |
| `POST` | `/api/shopping-list/suggest-low-stock` |
| `DELETE` | `/api/shopping-list/{item_id}` |
| `GET` | `/api/shopping-list/{item_id}` |
| `PUT` | `/api/shopping-list/{item_id}` |
| `GET` | `/api/shopping-stores` |
| `POST` | `/api/shopping-stores` |
| `DELETE` | `/api/shopping-stores/{store_id}` |
| `PATCH` | `/api/shopping-stores/{store_id}` |
| `GET` | `/api/stats` |
| `GET` | `/api/stats/expiring` |
| `GET` | `/api/tips` |
| `GET` | `/api/tips/items/{item_id}` |
| `GET` | `/api/tips/mine` |
| `GET` | `/api/tips/quick` |
| `GET` | `/api/users` |
| `GET` | `/api/user/cooking-preferences` |
| `PUT` | `/api/user/cooking-preferences` |
| `GET` | `/api/users/me` |
| `PATCH` | `/api/users/me` |
| `POST` | `/api/users/me/change-password` |
