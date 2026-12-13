#!/bin/sh
# Run both services' pytest suites from the repository root. Extra arguments go to both.
# With TEST_DATABASE_URL (set by scripts/test-env) or PG_TEST_URL, the Postgres tests run and must not skip.
#   PYTHON=<venv>/bin/python sh scripts/pytest-all.sh -q
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PY="${PYTHON:-python3}"
case "$PY" in */*) PY="$(cd "$(dirname "$PY")" && pwd)/$(basename "$PY")" ;; esac   # a relative venv path, before any cd
PG_TEST_URL="${PG_TEST_URL:-${TEST_DATABASE_URL:-}}"
if [ -n "$PG_TEST_URL" ]; then export PG_TEST_URL PG_TEST_REQUIRED=1; fi
echo "== api-gateway"
(cd "$ROOT/services/api-gateway" && "$PY" -m pytest -p no:cacheprovider -p no:asyncio tests "$@")
echo "== inventory-service"
(cd "$ROOT/services/inventory-service" && "$PY" -m pytest -p no:cacheprovider -p no:asyncio tests "$@")
