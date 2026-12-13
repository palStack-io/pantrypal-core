"""Passkeys against a real Postgres: add, sign in, rename, remove, and the refusals (catch-up Task 14; ported from
pantrypal_premium 6d1214c without the pending-deletion case: Core has no account deletion)."""
import os
import sys
import uuid
from datetime import datetime, timedelta

import pytest

os.environ["WEBAUTHN_RP_ID"] = "localhost"
os.environ["WEBAUTHN_ORIGINS"] = "http://localhost:8888"
os.environ.setdefault("SECRET_KEY", "test-secret")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
ORIGIN = "http://localhost:8888"
PW = "Correct-horse-9!"


@pytest.fixture(scope="module")
def client(pg_engine):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    import app.pg_auth as pg_auth
    from app.database import SessionLocal as real_session
    from app.gateway_common import limiter
    from app.routes import passkeys
    # pg_auth may have been imported while app.database was the unit-test stub: give it the real session here.
    saved = pg_auth.SessionLocal
    pg_auth.SessionLocal = real_session
    was_enabled = limiter.enabled
    limiter.enabled = False
    # The pg fixture re-imports app.routes.*, so app.routes.auth registers its limits a second time under the same
    # names and later modules would count each request twice: put the table back afterwards.
    saved_limits = {k: list(v) for k, v in limiter._route_limits.items()}
    app = FastAPI()
    app.state.limiter = limiter
    app.include_router(passkeys.router)
    yield TestClient(app)
    limiter.enabled = was_enabled
    limiter._route_limits.clear()
    limiter._route_limits.update(saved_limits)
    limiter.reset()   # no counts carried into the next module's rate-limit tests
    pg_auth.SessionLocal = saved


def _user():
    from app import pg_auth
    name = f"u{uuid.uuid4().hex[:10]}"
    user = pg_auth.create_user(name, PW, email=f"{name}@example.com")
    token = pg_auth.create_session(user_id=user["id"])
    return user["id"], {"Authorization": f"Bearer {token}"}


def _add(client, h, device, password=PW, name="Mac, Safari"):
    r = client.post("/api/passkeys/register/options", headers=h, json={"password": password})
    assert r.status_code == 200, r.text
    b = r.json()
    return client.post("/api/passkeys/register/verify", headers=h,
                       json={"challenge_id": b["challenge_id"], "credential": device.create(b["options"], ORIGIN),
                             "name": name})


def _signin(client, device, origin=ORIGIN):
    b = client.post("/api/auth/passkey/options").json()
    cred = device.get(b["options"], origin, rp_id="localhost")
    return client.post("/api/auth/passkey/verify", json={"challenge_id": b["challenge_id"], "credential": cred})


def _sql(sql, **params):
    from sqlalchemy import text

    from app.database import SessionLocal
    db = SessionLocal()
    try:
        db.execute(text(sql), params)
        db.commit()
    finally:
        db.close()


def test_add_then_sign_in(client):
    from passkey_device import Device
    uid, h = _user()
    d = Device()
    r = _add(client, h, d)
    assert r.status_code == 201 and r.json()["name"] == "Mac, Safari"
    r = _signin(client, d)
    assert r.status_code == 200 and r.json()["session_token"] and r.json()["user"]["id"] == uid
    got = client.get("/api/passkeys", headers=h).json()
    assert got["needs"] == "password" and got["passkeys"][0]["last_used_at"]


def test_wrong_password_adds_nothing(client):
    _, h = _user()
    r = client.post("/api/passkeys/register/options", headers=h, json={"password": "nope"})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "reauth_failed"


def test_google_account_needs_a_recent_sign_in(client):
    uid, h = _user()
    _sql("INSERT INTO oidc_connections (id, user_id, provider, provider_user_id, created_at) "
         "VALUES (:i, :u, 'google', :p, :t)", i=str(uuid.uuid4()), u=uid, p=uuid.uuid4().hex, t=datetime.utcnow())
    assert client.post("/api/passkeys/register/options", headers=h, json={}).status_code == 200
    _sql("UPDATE sessions SET created_at = :t WHERE user_id = :u", t=datetime.utcnow() - timedelta(hours=1), u=uid)
    r = client.post("/api/passkeys/register/options", headers=h, json={})
    assert r.status_code == 403 and r.json()["detail"]["code"] == "reauth_required"


def test_a_fresh_session_of_another_account_does_not_count_as_a_recent_sign_in(client):
    """Someone with an old session for one account sends a fresh token of their own: the check must not pass."""
    victim, old = _user()
    _sql("INSERT INTO oidc_connections (id, user_id, provider, provider_user_id, created_at) "
         "VALUES (:i, :u, 'google', :p, :t)", i=str(uuid.uuid4()), u=victim, p=uuid.uuid4().hex, t=datetime.utcnow())
    _sql("UPDATE sessions SET created_at = :t WHERE user_id = :u", t=datetime.utcnow() - timedelta(hours=1), u=victim)
    _, fresh = _user()
    token_old = old["Authorization"].split(" ", 1)[1]
    client.cookies.set("session_token", token_old)
    try:
        r = client.post("/api/passkeys/register/options", headers={"Authorization": "bearer " + fresh["Authorization"].split(" ", 1)[1]}, json={})
    finally:
        client.cookies.clear()
    assert r.status_code == 403 and r.json()["detail"]["code"] == "reauth_required"


def test_single_use_and_expired_challenge(client):
    from passkey_device import Device
    _, h = _user()
    d = Device()
    _add(client, h, d)
    b = client.post("/api/auth/passkey/options").json()
    cred = d.get(b["options"], ORIGIN, rp_id="localhost")
    body = {"challenge_id": b["challenge_id"], "credential": cred}
    assert client.post("/api/auth/passkey/verify", json=body).status_code == 200
    assert client.post("/api/auth/passkey/verify", json=body).status_code == 401
    b = client.post("/api/auth/passkey/options").json()
    _sql("UPDATE passkey_challenges SET expires_at = :t WHERE id = :i",
         t=datetime.utcnow() - timedelta(seconds=1), i=b["challenge_id"])
    cred = d.get(b["options"], ORIGIN, rp_id="localhost")
    assert client.post("/api/auth/passkey/verify",
                       json={"challenge_id": b["challenge_id"], "credential": cred}).status_code == 401


def test_wrong_origin_and_unknown_passkey(client):
    from passkey_device import Device
    _, h = _user()
    d = Device()
    _add(client, h, d)
    assert _signin(client, d, origin="https://evil.example").status_code == 401
    assert _signin(client, Device()).status_code == 401


def test_passkey_login_respects_disabled_account(client):
    from passkey_device import Device
    uid, h = _user()
    d = Device()
    _add(client, h, d)
    _sql("UPDATE users SET is_active = false WHERE id = :u", u=uid)
    r = _signin(client, d)
    assert r.status_code == 401 and "session_token" not in r.text


def test_passkey_off_when_rp_id_unset_logs_once(client, monkeypatch, caplog):
    import logging
    from app import passkey_store as store
    monkeypatch.delenv("WEBAUTHN_RP_ID", raising=False)
    monkeypatch.setattr(store, "_said_off", False)
    assert client.get("/api/auth/passkey/status").json() == {"enabled": False}
    with caplog.at_level(logging.INFO, logger="app.passkey_store"):
        for _ in range(3):
            r = client.post("/api/auth/passkey/options")
            assert r.status_code == 400 and r.json()["detail"] == store.NOT_SET_UP
    assert sum("Passkeys are off" in m for m in caplog.messages) == 1


def test_rename_and_remove_only_your_own(client):
    from passkey_device import Device
    _, h = _user()
    _, other = _user()
    d = Device()
    pid = _add(client, h, d).json()["id"]
    assert client.put(f"/api/passkeys/{pid}", headers=other, json={"name": "x"}).status_code == 404
    assert client.delete(f"/api/passkeys/{pid}", headers=other).status_code == 404
    assert client.put(f"/api/passkeys/{pid}", headers=h, json={"name": "  Work   laptop "}).json()["name"] == "Work laptop"
    assert client.delete(f"/api/passkeys/{pid}", headers=h).status_code == 204
    assert _signin(client, d).status_code == 401


def test_register_challenge_belongs_to_one_person(client):
    from passkey_device import Device
    _, h = _user()
    _, other = _user()
    b = client.post("/api/passkeys/register/options", headers=h, json={"password": PW}).json()
    r = client.post("/api/passkeys/register/verify", headers=other,
                    json={"challenge_id": b["challenge_id"], "credential": Device().create(b["options"], ORIGIN)})
    assert r.status_code == 400


def test_passkeys_go_with_the_account(client):
    from passkey_device import Device
    uid, h = _user()
    _add(client, h, Device())
    _sql("DELETE FROM sessions WHERE user_id = :u", u=uid)
    _sql("DELETE FROM users WHERE id = :u", u=uid)
    from sqlalchemy import text

    from app.database import SessionLocal
    db = SessionLocal()
    try:
        assert db.execute(text("SELECT count(*) FROM user_passkeys WHERE user_id = :u"), {"u": uid}).scalar() == 0
    finally:
        db.close()
