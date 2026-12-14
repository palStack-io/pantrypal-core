# PantryPal Changelog

## [2.0.0] - 2026-12-14

The first tagged Core release (and the first since 1.4.0). Images: `ghcr.io/palstack-io/pantrypal-*:2.0.0` (or `:2.0`); `:latest`
follows `main`. It is a major version because of the behaviour changes below: read them before you upgrade.

### Security: upgrade now
This release tightens several checks. There is no configuration to change for most installs; read "Behaviour
changes" below if you use `AUTH_MODE=smart`, a reverse proxy, SSO, or API keys.

- The local image file route serves only the product and recipe picture folders publicly. Your own uploaded photos
  need you to be signed in, and every path is resolved inside its folder.
- `AUTH_MODE=smart` decides by the address that connected to pantryPal's own nginx and ignores client-supplied
  forwarding headers. Sign-in rate limits now count per visitor.
- Changing your email address needs the new address confirmed again. Google, Apple and OIDC sign-in join an
  existing account by email only when both the provider and the account have verified that address. Google and
  Apple ID tokens are checked for their issuer.
- If you run `AUTH_MODE=smart` behind a reverse proxy or tunnel, visitors who come through it now have to sign in.
- Creating a new account through Google, Apple or OIDC sign-in now needs `ALLOW_REGISTRATION=true`.
- Picture uploads and deletions need write access.
- API keys belong to the account that made them. Making, listing and revoking keys needs a signed-in session; an
  API key cannot manage keys. A valid session is used before an API key sent with it.
- The API gateway refuses to start while a secret still holds a `CHANGEME` placeholder.
- Python and npm dependencies updated; Dependabot watches them.

### Behaviour changes
- **Smart mode behind a reverse proxy or tunnel:** requests that come through another proxy (Caddy, Traefik, Nginx
  Proxy Manager, Cloudflare Tunnel) now have to sign in. See "Smart mode and reverse proxies" in
  [docs/CONFIGURATION.md](docs/CONFIGURATION.md). New setting `TRUSTED_NETWORKS` in the compose files.
- **CORS:** `CORS_ORIGINS` no longer defaults to `*`. Empty means only `APP_URL`'s origin. The web app is served from
  the same origin and is not affected.
- **Email:** `.env.example` no longer pre-fills Gmail settings; email stays off until `SMTP_HOST`, `SMTP_USERNAME`
  and `SMTP_PASSWORD` are set. New settings in `.env.example`: `AUTH_MODE`, `ALLOW_REGISTRATION`, `COOKIE_SECURE`,
  `CORS_ORIGINS`.
- **API keys:** after the upgrade, keys made earlier are listed and managed only by admins. A read-only key can
  only read, on every route. A disabled account's keys stop working.
- **Google and Apple sign-in** create a new account only when `ALLOW_REGISTRATION=true`. Accounts made by
  self-registration while email is off are no longer marked as having a verified address.
- **SSO refusals** all give the same message, "Could not sign you in with this provider. Ask your admin." When
  an existing account holds the address but cannot be joined, the server log says which account and how to resolve
  it. Email lookups ignore case.
- **Sign-out** ends the session on the server in every sign-in mode.
- **Web app offline:** the service worker caches the inventory, shopping list, locations and categories for
  offline reading and clears that cache when you sign out. Signing out now also ends the session on the server.

### Added: Core catches up with hosted pantryPal
Everything below is in Core, complete and free, with no AI and no plan limits. The database gains new tables and
columns on the first start after the upgrade; nothing to run by hand. Back up first, as always.

- **A new look:** a side navigation on wide screens, Settings in the app, and a Not Found page.
- **Inventory:** new item cards and filters.
- **Item pages:**
  - dates, prices you typed with the store, and your own photo of the item;
  - "Opened it" and "Moved to the freezer" adjust the date;
  - with no printed date, a name that clearly matches a USDA FoodKeeper product gets an "about" date. FoodKeeper's
    data ships with pantryPal.
- **Keep it longer:** storage tips, a Make food last page, and a weekly check-in ("used it, or tossed it?") with the
  week's totals. Settings, Notifications shows the weekly card again.
- **Shopping list:**
  - grouped by store and aisle;
  - pantryPal picks an aisle for each item, and remembers the aisle you choose for that name;
  - adds made offline are sent once you're back online, and never twice;
  - checked items move into the pantry (the API takes a `location` for somewhere else).
- **Insights:** what is in your pantry and what to use first.
- **Recipes:**
  - add one by hand, or from a recipe page's link. The link is read from the page itself, with no AI; addresses on
    your own network are refused.
  - each recipe has its own page (`/recipes/<id>`), with what you have and what is missing. The missing items go to
    the shopping list in one tap, and you can scale a recipe to the servings you need.
- **Cooking mode:** step by step, with timers. When you finish, what you used comes out of the pantry.
- **Meal plan:**
  - suggestions from your own recipes that use what is about to expire, leaving out recipes with an allergy anyone in
    the household has set;
  - leftovers, which take nothing out of the pantry a second time, and meal times;
  - allergies and diet in the welcome tour and in Settings, Meal planning;
  - adding the plan's ingredients to the shopping list skips anything already on the list.
- **Passkeys:** sign in with Touch ID, Face ID, a phone or a security key. Off until you set `WEBAUTHN_RP_ID` (see
  `.env.example` and [docs/AUTHENTICATION.md](docs/AUTHENTICATION.md)); passkeys need https.
- **For the phone app:** `GET /api/auth/status` says `"server_edition": "core"` and `"api_version": 1`, and
  `GET /api/features` lists what this server offers. See [docs/api-edition.md](docs/api-edition.md).
- **Home Assistant:** shopping items take a `store_id` and an `aisle`. See [docs/HOME_ASSISTANT.md](docs/HOME_ASSISTANT.md).
- **The web font** is bundled with the app; your browser no longer loads it from Google Fonts.
- **New item pictures:** every pantry item picture is now a painted (Gouache) illustration, one picture for light and
  dark mode (`/pictures/v2/`). Lemons get their own picture. The old pictures stay under `/pictures/v1/` for older
  phone apps.

### Removed
- Internal templates and build scripts that pushed to an old Docker Hub account, and the phone app build scripts
  (the phone app lives in its own repository).

### Also since 1.4.0

- **Licence:** pantryPal Core is open source under the GNU AGPL v3 (see [LICENSE](LICENSE)).
- **Images:** prebuilt images are published to `ghcr.io/palstack-io/pantrypal-*`; `docker-compose.yml` pulls them.
- **Sign-in:** generic OIDC (Authentik, Keycloak, Authelia, Okta, Microsoft Entra ID) next to Google sign-in. No
  built-in admin password: the first admin's password comes from `ADMIN_DEFAULT_PASSWORD`.
- **Storage:** MinIO retired; pictures are stored on local disk under `./data`.
- **Meal plan:** a household meal calendar built from your recipes, with an `.ics` download.
- **Recipes:** a better "what can I make" matcher; one bad recipe no longer fails a whole Mealie or Tandoor import.
- **Web app:** reachable navigation on phones, accessibility and contrast fixes, dark mode for the sign-in pages,
  and a fix for a blank page after build.
- **Fixes:** clearing checked shopping items and deleting API keys no longer fail; the gateway no longer crashes when
  `SMTP_PORT` is unset; profile time zone.

## [1.4.0] - 2026-01-29

### Added
- **Shared Household Model**: Complete rewrite of data isolation model
  - **Shared Pantry**: One pantry for the whole household
  - **Shared Recipes**: Imported recipes visible to all users
  - **Per-User Preferences**: Favorites, notes, and cooking history are private per user
  - **New `UserRecipePreference` model** for storing per-user recipe data

- **Admin Promotion/Demotion**: Admins can now promote/demote users
  - Added `is_admin` field to user update endpoint
  - Safety: Cannot modify your own admin status
  - Safety: Cannot remove the last admin

- **Test Script**: Added `test_shared_household.sh` for verifying all features

### Changed
- **Registration Disabled by Default**: `ALLOW_REGISTRATION` now defaults to `false`
  - Admins create user accounts via Admin panel
  - More secure for household deployments

- **Recipe Integration Admin-Only**: Mealie/Tandoor configuration requires admin
  - All users can still import and view recipes
  - Only admins can configure the integration endpoints

- **Database**: Migrated from SQLite to PostgreSQL
  - Automatic migration for existing data
  - Recipe deduplication during migration

### Security
- Default admin credentials: `admin` / `admin` (no longer: since November 2026 the first admin password comes from `ADMIN_DEFAULT_PASSWORD`)
- Last admin protection prevents accidental lockout

---

## [Unreleased] - 2026-01-21

### Fixed
- **Password Reset Email Links**: Fixed issue where password reset and email verification links were missing port numbers, causing redirects to homepage instead of proper flows
  - Root cause: `APP_URL` environment variable didn't match actual service access URL
  - Solution: Updated `APP_URL` to `http://192.168.1.50:8080` to match nginx exposed port
  - Impact: Password reset and email verification now work correctly

### Added
- **Comprehensive Documentation**:
  - `backend/docs/BACKEND_SERVICE_TEMPLATE.md` - Complete template for creating new backend microservices with FastAPI
  - `backend/docs/FRONTEND_SERVICE_TEMPLATE.md` - Templates for web (React+Vite) and mobile (React Native+Expo) frontends
  - `backend/docs/TROUBLESHOOTING_EMAIL_LINKS.md` - Troubleshooting guide for email link issues
  - `mobile/TESTFLIGHT_DEPLOY.md` - Step-by-step TestFlight deployment workflow

### Changed
- **Environment Configuration**:
  - Enhanced `backend/.env.example` with detailed APP_URL configuration examples
  - Added port configuration guidance for different deployment scenarios
  - Documented when to include/exclude ports in APP_URL

- **Mobile App**:
  - Updated default API URL in `mobile/config.js` from `192.168.1.50:8888` to `192.168.1.50:8080`
  - Updated example URLs in LandingScreen to show proper port usage
  - No TestFlight push required (cosmetic changes only)

### Infrastructure
- **Docker Images**: Rebuilt and pushed all services to Docker Hub
  - Multi-architecture support: AMD64 + ARM64
  - Services: web-ui, api-gateway, inventory-service, lookup-service, nginx
  - (Those Docker Hub images are no longer updated; use `ghcr.io/palstack-io/pantrypal-*`.)

## [1.3.0] - Previous Release

### Features
- OIDC/OAuth authentication support (Google, Microsoft, Keycloak, Authentik)
- Biometric authentication for mobile (Face ID, Touch ID)
- Email verification flow
- Password reset flow
- Multi-user support with admin capabilities
- API key authentication for integrations
- Smart authentication mode (network-based access control)

### Services
- API Gateway (FastAPI + PostgreSQL) - Authentication, authorization, routing
- Inventory Service (FastAPI + PostgreSQL) - Item management, shopping lists
- Lookup Service (FastAPI + Open Food Facts) - Barcode lookup with caching
- Web UI (React + Vite) - Desktop/tablet dashboard
- Mobile App (React Native + Expo) - iOS app with barcode scanning
- Nginx - Reverse proxy and static file serving

---

## Version Format

Following Semantic Versioning (semver):
- **Major** (X.0.0): Breaking changes, major new features
- **Minor** (1.X.0): New features, backward compatible
- **Patch** (1.0.X): Bug fixes, documentation

## Deployment Notes

### Backend
```bash
cd backend
docker compose down
docker compose pull  # Pull latest images
docker compose up -d
```

### Mobile (TestFlight)
```bash
cd mobile
# Increment buildNumber in app.json
eas build --platform ios --profile preview --auto-submit
```

### Environment Variables
Always check `.env.example` for new variables after updates.

---

## Links

- **GitHub**: https://github.com/palStack-io/pantrypal-core
- **Images**: https://github.com/orgs/palStack-io/packages?repo_name=pantrypal-core
- **Documentation**: https://palstack.io/pantrypal/docs
- **Issues**: https://github.com/palStack-io/pantrypal-core/issues
