# Scripts

Helpers for working on pantryPal Core from a checkout.

## First run

```bash
./scripts/setup-env.sh   # writes .env from .env.example with generated secrets and prints the admin password
```

It never overwrites an existing `.env`.

## Run the stack from source

From the repository root:

```bash
npm run docker:build     # build every image from this checkout (docker-compose.dev.yml)
npm run docker:up        # start it on http://localhost:8888
npm run docker:down      # stop it
npm run docker:rebuild   # all three in a row
```

Release images are built and published to `ghcr.io/palstack-io/pantrypal-*` by the GitHub workflow in
`.github/workflows/docker-build.yml`; there is no manual push step.

## Smoke tests

Run against a running stack (default `http://localhost:8888`):

```bash
SMOKE_ADMIN_PASS=... ./scripts/smoke_test.sh http://localhost:8888   # health, auth, API keys, items, shopping, stats, profile;
# registration is off by default, so give the admin password; the run deletes what it creates
BASE_URL=http://localhost:8888 ./scripts/test_shared_household.sh   # shared household: accounts, inventory, recipes
./scripts/test_backend.sh                                            # older recipe and image checks
```

`test_backend.sh` still has a section for MinIO, which pantryPal no longer uses; those checks report a failure
and can be ignored.

## Unit tests

From the repository root, with Docker running:

```bash
scripts/test-env            # starts a throwaway Postgres (127.0.0.1:5437), runs both services' pytest, Postgres tests included
scripts/test-env test -k upgrade    # extra arguments go to pytest
scripts/test-env down       # removes the database container
PYTHON=.venv/bin/python scripts/test-env   # use a virtualenv with both services' requirements (and requirements-dev.txt)
```

Without Docker, `sh scripts/pytest-all.sh` runs the same suites and skips the Postgres tests.
The Postgres tests include the upgrade tests: they load the schema of an older release
(`services/api-gateway/tests/pg/fixtures/`), run each service's start-up migrations, and check no row or column is lost.

The web app: `cd services/web-ui && npm ci && npm test` (the `node --test` files, then vitest).
