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
BASE_URL=http://localhost:8888 ./scripts/test_shared_household.sh   # shared household: accounts, inventory, recipes
./scripts/test_backend.sh                                            # older recipe and image checks
```

`test_backend.sh` still has a section for MinIO, which pantryPal no longer uses; those checks report a failure
and can be ignored.

## Unit tests

```bash
cd services/api-gateway
pip install -r requirements.txt pytest
pytest tests/ -q -p no:asyncio
```
