"""Rules for Google/Apple sign-in on a Core server.

- A Google access token is accepted only when Google says it was issued to this server's client ID.
- A new account is made from Google/Apple sign-in only when ALLOW_REGISTRATION is on.
- An email already used by an account that cannot be joined is refused with the same message as a missing
  account (nothing says the account exists), and the server log tells the admin how to resolve it.
- Email lookups ignore case, like the uniqueness check.
- Changing your email also stops password reset links sent before the change.
"""
import asyncio
from datetime import datetime, timedelta

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import main, oidc, pg_auth
from app.routes import auth as auth_routes
from app.models import Base, PasswordResetToken, User


@pytest.fixture
def db(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(pg_auth, "SessionLocal", Session)
    s = Session()
    s.add(User(id="u1", username="ann", password_hash="x", email="ann@example.com", email_verified=True))
    s.add(User(id="u2", username="bob", password_hash="x", email="bob@example.com", email_verified=False))
    s.commit()
    yield s
    s.close()


def _mock_google(monkeypatch, aud):
    def handler(request):
        if "tokeninfo" in str(request.url):
            return httpx.Response(200, json={"aud": aud, "azp": aud})
        if "openid-configuration" in str(request.url):
            return httpx.Response(200, json={"userinfo_endpoint": "https://google.test/userinfo"})
        return httpx.Response(200, json={"sub": "g1", "email": "ann@example.com", "email_verified": True})

    real = httpx.AsyncClient
    monkeypatch.setattr(oidc.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler)))
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "our-client")


def test_access_token_for_another_app_is_refused(monkeypatch):
    _mock_google(monkeypatch, "someone-elses-client")
    with pytest.raises(ValueError):
        asyncio.run(oidc.fetch_userinfo("google", "tok"))


def test_access_token_for_this_server_is_accepted(monkeypatch):
    _mock_google(monkeypatch, "our-client")
    assert asyncio.run(oidc.fetch_userinfo("google", "tok"))["sub"] == "g1"


def _login(monkeypatch, claims, registration="false"):
    async def fake_verify(provider, token):
        return claims

    monkeypatch.setattr(auth_routes, "verify_id_token", fake_verify)
    monkeypatch.setenv("ALLOW_REGISTRATION", registration)
    return TestClient(main.app).post("/api/auth/oidc", json={"provider": "apple", "id_token": "t"})


def test_no_new_account_without_registration(db, monkeypatch):
    r = _login(monkeypatch, {"sub": "a1", "email": "new@example.com", "email_verified": "true"})
    assert r.status_code == 403
    assert db.query(User).filter(User.email == "new@example.com").first() is None


def test_new_account_when_registration_is_on(db, monkeypatch):
    r = _login(monkeypatch, {"sub": "a2", "email": "new@example.com", "email_verified": "true"}, "true")
    assert r.status_code == 200, r.text


def test_verified_account_is_joined(db, monkeypatch):
    r = _login(monkeypatch, {"sub": "a3", "email": "ann@example.com", "email_verified": "true"})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["id"] == "u1"


def test_unverified_local_account_is_refused_generically_and_logged(db, monkeypatch, caplog):
    caplog.set_level("WARNING", logger=main.logger.name)
    r = _login(monkeypatch, {"sub": "a4", "email": "bob@example.com", "email_verified": "true"}, "true")
    assert r.status_code == 403
    assert r.json()["detail"] == auth_routes.SSO_REFUSED_DETAIL
    assert "account u2 already uses the address" in caplog.text
    assert pg_auth.find_oidc_connection("apple", "a4") is None
    assert db.query(User).filter(User.email == "bob@example.com").count() == 1


def test_refusal_does_not_say_whether_an_account_exists(db, monkeypatch):
    taken = _login(monkeypatch, {"sub": "a5", "email": "bob@example.com", "email_verified": "true"})
    missing = _login(monkeypatch, {"sub": "a6", "email": "nobody@example.com", "email_verified": "true"})
    assert taken.status_code == missing.status_code == 403
    assert taken.json() == missing.json() == {"detail": auth_routes.SSO_REFUSED_DETAIL}


def test_unverified_provider_claim_does_not_join_a_verified_account(db, monkeypatch):
    r = _login(monkeypatch, {"sub": "a7", "email": "ann@example.com", "email_verified": "false"}, "true")
    assert r.status_code == 403
    assert r.json()["detail"] == auth_routes.SSO_REFUSED_DETAIL
    assert pg_auth.find_oidc_connection("apple", "a7") is None


def test_find_user_by_email_ignores_case(db):
    assert pg_auth.find_user_by_email("ANN@Example.com")["id"] == "u1"
    assert pg_auth.find_user_by_email(" ann@example.com ")["id"] == "u1"
    assert pg_auth.find_user_by_email("") is None


def test_mixed_case_provider_email_joins_the_verified_account(db, monkeypatch):
    r = _login(monkeypatch, {"sub": "a8", "email": "Ann@Example.COM", "email_verified": True})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["id"] == "u1"


def test_email_change_stops_old_reset_links(db):
    db.add(PasswordResetToken(user_id="u1", token="reset-1", created_at=datetime.utcnow(),
                              expires_at=datetime.utcnow() + timedelta(hours=1), used=False))
    db.commit()
    pg_auth.update_user_profile("u1", email="ann.new@example.com")
    assert pg_auth.use_reset_token("reset-1", "A-new-password-123") is False


def test_self_registration_without_email_leaves_the_address_unverified(db, monkeypatch):
    monkeypatch.setenv("ALLOW_REGISTRATION", "true")
    monkeypatch.setattr(auth_routes, "is_email_configured", lambda: False)
    r = TestClient(main.app).post("/api/auth/register", json={
        "username": "carl", "password": "Carl-password-123", "email": "carl@example.com"})
    assert r.status_code == 200, r.text
    db.expire_all()
    assert db.query(User).filter(User.username == "carl").one().email_verified is False
