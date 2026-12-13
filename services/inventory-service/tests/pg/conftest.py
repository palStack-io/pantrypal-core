"""Postgres-backed tests for the inventory service (PG_TEST_URL; skipped without it unless PG_TEST_REQUIRED=1)."""
import importlib.util
import os
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text

PG_URL = os.environ.get("PG_TEST_URL", "")
PG_REQUIRED = os.environ.get("PG_TEST_REQUIRED") == "1"

# The upgrade fixtures and their loader live with the gateway's Postgres tests; both services read the same install.
_spec = importlib.util.spec_from_file_location(
    "pp_upgrade", Path(__file__).resolve().parents[3] / "api-gateway" / "tests" / "pg" / "upgrade.py")
upgrade = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(upgrade)


@pytest.fixture(scope="session")
def pg_server():
    reason = None
    if not PG_URL:
        reason = "PG_TEST_URL not set"
    else:
        engine = create_engine(PG_URL)
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
        except Exception as exc:
            reason = f"Postgres not reachable at PG_TEST_URL: {exc}"
        finally:
            engine.dispose()
    if reason:
        if PG_REQUIRED:
            pytest.fail(f"PG_TEST_REQUIRED=1 but {reason}", pytrace=False)
        pytest.skip(reason)
    return PG_URL
