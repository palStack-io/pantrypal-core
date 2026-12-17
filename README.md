<p align="center">
  <img src="pantryPal.png" width="112" alt="The pantryPal mark">
</p>

<h1 align="center">pantryPal</h1>

<p align="center">
  <strong>Know what's in your kitchen. Use it before it goes off.</strong><br>
  Track what you buy, see what expires soon, keep one shopping list for the household, and cook from what you have.
</p>

<p align="center">
  <a href="LICENSE"><img alt="license: AGPL-3.0-only" src="https://img.shields.io/badge/license-AGPL--3.0--only-FA7B17"></a>
  <a href="https://github.com/orgs/palStack-io/packages?repo_name=pantrypal-core"><img alt="images: ghcr.io" src="https://img.shields.io/badge/images-ghcr.io-555"></a>
  <a href="docs/HOME_ASSISTANT.md"><img alt="works with: Home Assistant" src="https://img.shields.io/badge/works%20with-Home%20Assistant-555"></a>
  <a href="https://discord.gg/mcgcp7RdYs"><img alt="chat: Discord" src="https://img.shields.io/badge/chat-Discord-555"></a>
</p>

<p align="center">
  <a href="https://pantrydemo.palstack.io"><img alt="Try the demo" src="https://img.shields.io/badge/Try%20the%20demo-pantrydemo-FA7B17?style=for-the-badge"></a>
  &nbsp;
  <a href="#quick-start"><img alt="Self-host it" src="https://img.shields.io/badge/Self--host%20it-Docker-FA7B17?style=for-the-badge"></a>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> &middot;
  <a href="https://palstack.io/pantrypal/docs">Documentation</a> &middot;
  <a href="https://palstack.io/pantrypal">Website</a> &middot;
  <a href="https://palstack.io">palStack.io</a>
</p>

<p align="center">
  <img src="docs/screenshots/inventory.png" alt="The inventory: each item with its drawn picture, where it is kept and the days left before it expires, soonest first; a check-in card and the Use these first panel at the top" width="900">
</p>

pantryPal is a pantry tracker you run on your own server. Type in what you buy, see what is about to expire,
keep one shared shopping list for the household, and find recipes that use what you already have. No analytics, no
tracking, no AI, and nothing about your kitchen is sent to us.

This repository is **pantryPal Core**: open source (AGPL-3.0-only), complete, and free to self-host.

> [!WARNING]
> **pantryPal is under active development.** Configuration, APIs and the database schema can still change between
> releases. Back up before upgrading, and read the [changelog](CHANGELOG.md) first.

## Quick start

Three commands. Nothing to build: the compose file pulls prebuilt images.

```bash
git clone https://github.com/palStack-io/pantrypal-core.git && cd pantrypal-core
./scripts/setup-env.sh        # writes .env with generated secrets and prints your admin password
docker compose up -d
```

Open **http://localhost:8888** and sign in as `admin` with the password the script printed. Then change it in
**Settings, Security**, and add household members in **Settings, User management** (open registration is off by
default). Without email set up, you give each new member a first password there and tell them what it is. Set
`HTTP_PORT` in `.env` to serve on another port.

pantryPal ships with no secrets and **refuses to start** without them, or on a `CHANGEME` placeholder; that is what
`setup-env.sh` fills in. It never overwrites an existing `.env`.

**Only want the compose file?** In an empty folder:

```bash
curl -fsSL -O https://raw.githubusercontent.com/palStack-io/pantrypal-core/main/docker-compose.yml
curl -fsSL -o .env.example https://raw.githubusercontent.com/palStack-io/pantrypal-core/main/.env.example
curl -fsSL https://raw.githubusercontent.com/palStack-io/pantrypal-core/main/scripts/setup-env.sh | sh
docker compose up -d
```

You need Docker with the Compose plugin, 1 GB of RAM and 2 GB of disk. Images are `linux/amd64`; on ARM, build from
source with `docker-compose.dev.yml`. Put pantryPal behind a reverse proxy with HTTPS (Caddy, nginx, Traefik) before
you open it to the internet, and set `APP_URL` and the `SMTP_*` settings in `.env` if you want password-reset and
invitation emails.

**Upgrading:** `docker compose pull && docker compose up -d`. The current release has security fixes; upgrade soon if
you run an older image. **Back up:** set `DB_BACKUP_ENABLED=true` for scheduled database and picture backups; see
[docs/BACKUP_AND_RESTORE.md](docs/BACKUP_AND_RESTORE.md). Other ways to run it: `docker-compose.dev.yml` builds every
service from this checkout, and `docker-compose-portainer.yml` is one file for the Portainer stack editor.

No install at all? The **[live demo](https://pantrydemo.palstack.io)** shows the hosted edition.

## Core and hosted: what is in this repository

| | pantryPal Core (this repo, self-hosted) | Hosted pantryPal (palstack.io) |
|---|---|---|
| Inventory, barcode lookup, expiry tracking, locations, categories, QR labels | Yes | Yes |
| Item pages, drawn item pictures, your own item photos, dates from USDA FoodKeeper, storage tips, the weekly check-in | Yes | Yes |
| Shopping list by store and aisle, works offline | Yes | Yes |
| Recipes by hand, from a link or from Mealie or Tandoor; cooking mode | Yes | Yes |
| Meal plan with suggestions from your own recipes, leftovers and meal times | Yes | Yes |
| Insights | Yes | Yes |
| Home Assistant and API keys | Yes | Yes |
| Password, passkey and Google sign-in | Yes | Yes |
| Any OIDC provider (Authentik, Keycloak, Authelia, Entra ID) | Yes | No |
| Households | One shared pantry per server | Several pantries, with paid plans |
| Receipt scanning, recipes and plans written by AI | No | Paid plans |
| Backups | Built-in backup container you run | Managed |
| Phone app (iOS and Android), with Apple sign-in | In the works: a one-time fee, from January 2027 | Included |

**The app for Core.** The pantryPal phone app will connect to your own server, not ours, as a one-time fee rather than a
subscription. Connected to a Core server, it offers what that server has: the features in the Core column above.

Everything in Core stays open source and complete. The hosted edition funds this work; it takes nothing away from it.

## What you get

- **Inventory by location.** Fridge, freezer, pantry or your own locations, with categories, quantities and notes.
- **Adding what you buy.** One item at a time with its name, place and date, or several at once as a typed list.
- **Barcode lookup through the API.** Add an item to `POST /api/items` with a barcode (Home Assistant, a script, the
  phone app) and the product details come from Open Food Facts, with a UPCitemDB fallback, cached for 30 days. The
  web app does not look up barcodes.
- **Drawn item pictures.** About 540 everyday foods and household basics have a gouache painting of their own, shipped
  with pantryPal and matched by the item's name ("Tortilla chips", "Frozen mixed vegetables"); anything else shows its
  category icon. Drawn locally with an open model (FLUX.2 klein, Apache-2.0); how they are made and checked is in
  [`scripts/pictures/README.md`](scripts/pictures/README.md).
- **Item pages.** Each item's dates, where it is kept, what you paid and where, and a photo you take yourself.
- **Dates you can trust.** The printed date comes first. With none, a name that clearly matches a
  [USDA FoodKeeper](https://catalog.data.gov/dataset/fsis-foodkeeper-data) product gets an "about" date, marked as an
  estimate; "Opened it" and "Moved to the freezer" adjust it. FoodKeeper's data ships with pantryPal.
- **Expiry tracking.** Every item shows the days it has left, marked as it gets close (a week, then three days) and
  once it has passed, with Expiring soon and Expired views.
- **Keep it longer.** Storage tips for what is about to go off, a Make food last page, and a weekly check-in
  ("used it, or tossed it?") with the week's totals: used in time, used in cooking, lost to waste.
- **One shopping list for the household,** grouped by store and aisle; pantryPal picks an aisle for each item
  and remembers the one you choose. It keeps working when the connection drops and catches up when it is back;
  checked items move into the pantry.
- **Recipes.** Add your own by hand, from a recipe page's link (read from the page itself, no AI), or from your own
  [Mealie](https://mealie.io) or [Tandoor](https://tandoor.dev) server. Each recipe shows what you have and adds
  what is missing to the shopping list; scale it to the servings you need.
- **Cooking mode.** Step by step with timers; when you finish, what you used comes out of the pantry.
- **Meal plan.** A household meal calendar built from your recipes, with suggestions that use what is about to
  expire (picked from your own recipes, no AI, leaving out anything with an allergy anyone in the household has set),
  leftovers, meal times, and an `.ics` download for your calendar app.
- **Insights.** What is in your pantry and what to use first: how items got there, top categories and locations.
- **QR labels and CSV export** for jars, leftovers and backups of your data.
- **Home Assistant.** Read expiring items and manage the shopping list over the REST API with an API key.
  See [docs/HOME_ASSISTANT.md](docs/HOME_ASSISTANT.md).
- **Sign-in your way.** Password accounts, passkeys (Touch ID, Face ID, a phone or a security key; needs https),
  Google sign-in, or any OIDC provider (Authentik, Keycloak, Authelia, Okta, Microsoft Entra ID).
- **Installable web app** with dark mode. Your inventory and shopping list stay readable when the connection drops.

<p align="center">
  <img src="docs/screenshots/recipes.png" alt="Recipes that use what is about to expire, each with how much of it is in your pantry and which expiring items it uses" width="49%" />
  <img src="docs/screenshots/meal-plan-dark.png" alt="The meal plan in dark mode: a week of dinners, today's meals by slot, and the items to use first with recipe ideas for them" width="49%" />
</p>
<p align="center">
  <img src="docs/screenshots/shopping-dark.png" alt="The shopping list in dark mode, grouped by aisle, with a store picker at the top" width="49%" />
  <img src="docs/screenshots/insights-dark.png" alt="Insights in dark mode: how many items need using this week, fresh, soon and expired, and the top categories and locations" width="49%" />
</p>

## Your data stays on your server

No analytics, no telemetry, no AI. Your inventory, lists, recipes and accounts live in your own Postgres database and
your own `./data` folder, and nothing about them is sent to us.

A few lookups do leave your server, and you can see each one in the code:

- **Barcode lookups** send the barcode (nothing else) to [Open Food Facts](https://world.openfoodfacts.org), and to
  UPCitemDB when Open Food Facts has no match. Results are cached for 30 days.
- **Recipe imports** talk only to the Mealie or Tandoor server you configure.
- **Adding a recipe from a link** fetches that one page from the site you paste. pantryPal refuses addresses on your
  own network, and reads only the recipe on the page.
- **Sign-in with Google or an OIDC provider**, only if you switch it on, talks to that provider.
- **Email** goes through the SMTP server you set, only if you set one.

If someone else runs your server, they hold the database, the backups and the mail server. That is true of any app you
do not host yourself; the difference is that you can read every line of this one.

## Removing pantryPal and all its data

There is no undo, so export first:

- your inventory as CSV, in **Settings, Import and export**;
- the meal plan as an `.ics` file, with **Export** on the meal plan;
- everything else (recipes, lists, accounts): make a database backup, see [docs/BACKUP_AND_RESTORE.md](docs/BACKUP_AND_RESTORE.md).

The steps below delete `backups/` and then the whole folder, `.env` included. Copy any backup you want to keep, and
`.env` (a restore needs its secrets), somewhere outside the folder first.

Then `cd` into the folder you installed pantryPal in, and run:

```bash
docker compose down -v      # stops pantryPal and deletes its containers and the database volume
docker run --rm -v "$PWD":/install alpine rm -rf /install/data /install/backups   # photos and backups
```

`down -v` leaves the `data/` folder (your photos and recipe pictures) and `backups/`. Their files belong to the
containers' user, so a plain `rm -rf` is refused; the second line removes them from inside a container (or use
`sudo rm -rf data backups`). Last, delete the folder itself: it still holds `.env` with your secrets.

Installed with `docker-compose-portainer.yml`? It keeps everything in named volumes instead of folders: delete the
stack in Portainer, then its `postgres_data`, `gateway_data` and `backup_data` volumes (Volumes, or
`docker volume ls` and `docker volume rm`).

Core has no "delete my account". An admin removes a member in **Settings, User management**.

## Documentation

| Guide | What's in it |
|---|---|
| [Configuration](docs/CONFIGURATION.md) | Every `.env` setting, sign-in modes, the shared household, recipe integrations |
| [Authentication](docs/AUTHENTICATION.md) | Sessions, passkeys, API keys, Google and OIDC setup |
| [Home Assistant](docs/HOME_ASSISTANT.md) | Sensors, shopping-list automations, API keys |
| [API edition](docs/api-edition.md) | How the phone app tells a Core server from hosted, and the endpoints Core answers |
| [Deployment](docs/DEPLOYMENT.md) | Reverse proxies, HTTPS, Portainer |
| [Backup and restore](docs/BACKUP_AND_RESTORE.md) | Scheduled backups and how to restore them |
| [Email link troubleshooting](docs/TROUBLESHOOTING_EMAIL_LINKS.md) | When reset links point at the wrong address |
| [Changelog](CHANGELOG.md) | What changed, release by release |
| [Contributing](CONTRIBUTING.md) | How to report a bug or suggest an idea |

Full documentation: **[palstack.io/pantrypal/docs](https://palstack.io/pantrypal/docs)**.

## Contributing

We are not taking code contributions for now; see [CONTRIBUTING.md](CONTRIBUTING.md). Bug reports, ideas and
questions are very welcome: open an [issue](https://github.com/palStack-io/pantrypal-core/issues) or join us on
[Discord](https://discord.gg/mcgcp7RdYs). For a bug, include the steps, what you expected and what happened.

Found a security problem? Please report it privately; see [SECURITY.md](https://github.com/palStack-io/.github/blob/main/SECURITY.md).

## Licence

pantryPal Core is licensed under the [GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`).
You can use it for any purpose, change it and self-host it. If you run a modified version as a network service, you
must offer its users the source code of your version under the same licence.

If you cannot meet the AGPL's terms, palStack LLC offers a commercial licence: see [COMMERCIAL.md](COMMERCIAL.md).
The names and logos are not covered by the code licence: see [TRADEMARKS.md](TRADEMARKS.md).

Copyright (c) 2025-2026 palStack LLC.

## Contact

[Discord](https://discord.gg/mcgcp7RdYs) · [palstack.io](https://palstack.io) ·
[Issues](https://github.com/palStack-io/pantrypal-core/issues)

<div align="center">
  <sub>Built by palStack. Everyday tools for food, money, home and friends.</sub>
</div>
