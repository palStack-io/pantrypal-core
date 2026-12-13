# Contributing

Thank you for your interest in pantryPal Core.

**We are not taking code contributions for now.** We are still setting up how we review, test and build outside
changes. Pull requests will be closed with a link to this page. This is not a judgement on your work.

What helps a lot, and is very welcome:

- **Bug reports:** open an [issue](https://github.com/palStack-io/pantrypal-core/issues) with the steps, what you
  expected and what happened.
- **Ideas and questions:** open an issue or join us on [Discord](https://discord.gg/mcgcp7RdYs).
- **Security problems:** please report them privately; see
  [SECURITY.md](https://github.com/palStack-io/.github/blob/main/SECURITY.md).

## Running the tests

Useful for checking a bug report or your own fork. Three suites, the same ones CI runs:

```bash
# The gateway and the inventory service (pytest, with a throwaway Postgres in Docker)
python3 -m venv .venv
.venv/bin/pip install -r services/api-gateway/requirements.txt -r services/inventory-service/requirements-dev.txt pytest
PYTHON=.venv/bin/python scripts/test-env      # starts Postgres on 127.0.0.1:5437, runs both suites
scripts/test-env down                         # removes the database container

# The web app
cd services/web-ui
npm ci
npm test              # node --test, then vitest
npm run typecheck
npm run build
```

On Node 25 or newer, run the web tests with `NODE_OPTIONS=--no-experimental-webstorage`. More on the scripts, and on
the smoke tests against a running stack, in [scripts/README.md](scripts/README.md).

When we open contributions, we will ask contributors to sign a short contributor agreement first. It lets palStack
LLC keep offering the code under both the AGPL and a commercial licence. This page will say how.
