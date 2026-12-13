"""One email address belongs to one account, whatever its letter case.

- Making an account, signing in by email and asking for a password reset all ignore case.
- Start-up adds a unique index on lower(email). If an older install already holds two accounts whose addresses
  differ only in case, start-up does not fail: it logs the account ids for the admin and skips the index.
- An unverified account on an address does not join a provider sign-in; the admin resolves it by changing that
  account's email or deleting it, and the next provider sign-in then works.
"""
import logging

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import email_index, main, pg_auth
from app.routes import auth as auth_routes
from app.models import Base, User


@pytest.fixture
def engine():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    return engine


@pytest.fixture(autouse=True)
def fresh_rate_limits():
    # /api/auth/oidc allows 10 tries a minute per address; these tests share one test-client address.
    main.limiter.reset()
    yield
    main.limiter.reset()


@pytest.fixture
def db(engine, monkeypatch):
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(pg_auth, "SessionLocal", Session)
    # bcrypt is slow; the hash itself is not what these tests check.
    monkeypatch.setattr(pg_auth, "hash_password", lambda p: "h:" + p)
    monkeypatch.setattr(pg_auth, "verify_password", lambda p, h: h == "h:" + p)
    s = Session()
    s.add(User(id="u1", username="ann", password_hash="h:Ann-password-123", email="ann@example.com",
               email_verified=True))
    s.commit()
    yield s
    s.close()


def test_a_new_account_cannot_take_an_address_in_another_case(db):
    with pytest.raises(ValueError):
        pg_auth.create_user("ann2", "Ann2-password-123", email="Ann@Example.COM")
    assert db.query(User).count() == 1


def test_sign_in_by_email_ignores_case(db):
    assert pg_auth.authenticate_user("ANN@example.com", "Ann-password-123")["id"] == "u1"


def test_password_reset_ignores_case(db):
    assert pg_auth.create_password_reset_token("Ann@Example.com")


def _index_names(engine):
    # SQLAlchemy's inspector leaves out expression indexes on SQLite, so read the catalogue directly.
    with engine.connect() as conn:
        return {r[0] for r in conn.execute(text("SELECT name FROM sqlite_master WHERE type = 'index'"))}


def test_start_up_adds_a_unique_index_on_lower_email(engine, db):
    with engine.connect() as conn:
        assert email_index.ensure_lower_email_index(conn) is True
        assert email_index.ensure_lower_email_index(conn) is True  # runs again on every start
    assert email_index.INDEX_NAME in _index_names(engine)
    db.add(User(id="u9", username="ann9", password_hash="x", email="ANN@example.com"))
    with pytest.raises(IntegrityError):
        db.commit()


def test_existing_case_duplicates_do_not_stop_start_up(engine, db, caplog):
    db.add(User(id="u2", username="ann_two", password_hash="x", email="Ann@Example.com"))
    db.commit()
    caplog.set_level(logging.WARNING, logger=email_index.logger.name)
    with engine.connect() as conn:
        assert email_index.ensure_lower_email_index(conn) is False
        conn.execute(text("SELECT 1"))  # the connection is still usable for the migrations after this one
    assert email_index.INDEX_NAME not in _index_names(engine)
    assert "u1" in caplog.text and "u2" in caplog.text
    assert "ann@example.com" not in caplog.text.lower()  # ids, not addresses, in the log


def _sso(monkeypatch, claims, registration="false"):
    async def fake_verify(provider, token):
        return claims

    monkeypatch.setattr(auth_routes, "verify_id_token", fake_verify)
    monkeypatch.setenv("ALLOW_REGISTRATION", registration)
    return TestClient(main.app).post("/api/auth/oidc", json={"provider": "apple", "id_token": "t"})


def test_admin_resolves_an_unverified_claim_on_the_address(db, monkeypatch):
    db.add(User(id="u3", username="squatter", password_hash="x", email="carl@example.com", email_verified=False))
    db.commit()
    claims = {"sub": "c1", "email": "carl@example.com", "email_verified": True}
    assert _sso(monkeypatch, claims, "true").status_code == 403
    # The admin moves the unverified account off the address (or deletes it) ...
    pg_auth.update_user_profile("u3", email="squatter-moved@example.com")
    # ... and the provider-verified owner can now sign in.
    r = _sso(monkeypatch, claims, "true")
    assert r.status_code == 200, r.text
    assert r.json()["user"]["id"] != "u3"


def test_a_blank_email_is_stored_as_no_email(db):
    pg_auth.create_user("dan", "Dan-password-123", email="   ")
    pg_auth.create_user("eve", "Eve-password-123", email="")
    db.expire_all()
    assert db.query(User).filter(User.username.in_(["dan", "eve"])).filter(User.email.isnot(None)).count() == 0
