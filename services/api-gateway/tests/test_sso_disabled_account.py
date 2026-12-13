"""Sign-in with Google, Apple or OIDC never joins a disabled account by email.

A disabled account with a verified address is refused with the same message as any other refusal; no provider
link and no new account are made.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import main, pg_auth
from app.routes import auth as auth_routes
from app.models import Base, OIDCConnection, User


@pytest.fixture(autouse=True)
def fresh_rate_limits():
    main.limiter.reset()
    yield
    main.limiter.reset()


@pytest.fixture
def db(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(pg_auth, "SessionLocal", Session)
    s = Session()
    s.add(User(id="u1", username="ann", password_hash="x", email="ann@example.com", email_verified=True,
               is_active=False))
    s.commit()
    yield s
    s.close()


def test_can_auto_link_needs_an_active_account():
    user = {"id": "u1", "email_verified": True, "is_active": True}
    assert pg_auth.can_auto_link(user, True) is True
    assert pg_auth.can_auto_link({**user, "is_active": False}, True) is False


def _sso(monkeypatch, claims, registration="false"):
    async def fake_verify(provider, token):
        return claims

    monkeypatch.setattr(auth_routes, "verify_id_token", fake_verify)
    monkeypatch.setenv("ALLOW_REGISTRATION", registration)
    return TestClient(main.app).post("/api/auth/oidc", json={"provider": "apple", "id_token": "t"})


def test_provider_sign_in_never_joins_a_disabled_account(db, monkeypatch):
    r = _sso(monkeypatch, {"sub": "d1", "email": "ann@example.com", "email_verified": True}, "true")
    assert r.status_code == 403
    assert r.json()["detail"] == auth_routes.SSO_REFUSED_DETAIL
    assert db.query(OIDCConnection).count() == 0
    assert db.query(User).count() == 1
