"""Test fixtures for the inventory service.

DATABASE_URL points at SQLite before app.main is imported, so the service imports without a live
Postgres. `client` gives each test a fresh in-memory database (one shared connection, so every
session sees the same tables) with the categories and locations seeded as at startup.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))  # app importable under plain `pytest`
os.environ["DATABASE_URL"] = "sqlite:///:memory:"   # never a real database, even if the shell sets one
os.environ.pop("INTERNAL_SERVICE_TOKEN", None)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app import main  # noqa: E402


@pytest.fixture
def session_factory():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    main.Base.metadata.create_all(bind=engine)
    factory = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = factory()
    try:
        main.seed_categories(db)
        main.seed_locations(db)
    finally:
        db.close()
    yield factory
    engine.dispose()


@pytest.fixture
def client(session_factory):
    def _db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    main.app.dependency_overrides[main.get_db] = _db
    try:
        yield TestClient(main.app)   # not entered: the startup hook (Postgres migrations, scheduler) does not run
    finally:
        main.app.dependency_overrides.clear()
