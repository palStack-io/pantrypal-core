"""API keys belong to the account that made them.

Making, listing and revoking keys needs a signed-in person, never an API key (so a read-only key cannot mint a
write key). Members see and revoke only their own keys; an admin sees and manages every key, including keys made
before owners were recorded.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import auth, main, pg_api_keys
from app.models import Base

SESSIONS = {
    "ann-token": {"id": "ann", "username": "ann", "is_admin": False, "is_demo": False},
    "bob-token": {"id": "bob", "username": "bob", "is_admin": False, "is_demo": False},
    "admin-token": {"id": "adm", "username": "admin", "is_admin": True, "is_demo": False},
}


@pytest.fixture
def client(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    monkeypatch.setattr(pg_api_keys, "SessionLocal", sessionmaker(bind=engine))
    # bcrypt is slow; the hash itself is not what these tests check.
    monkeypatch.setattr(pg_api_keys, "hash_api_key", lambda k: "h:" + k)
    monkeypatch.setattr(pg_api_keys, "verify_api_key", lambda k, h: h == "h:" + k)
    monkeypatch.setattr(auth, "validate_session", lambda t: SESSIONS.get(t))
    monkeypatch.setattr(auth, "validate_api_key", pg_api_keys.validate_api_key)
    monkeypatch.setattr(auth, "AUTH_MODE", "full")
    return TestClient(main.app)


def _as(token):
    return {"Authorization": f"Bearer {token}"}


def _make(client, token, name="k", read_only=False):
    r = client.post("/api/auth/keys", json={"name": name, "is_read_only": read_only}, headers=_as(token))
    assert r.status_code == 200, r.text
    return r.json()


def _ids(client, token):
    r = client.get("/api/auth/keys", headers=_as(token))
    assert r.status_code == 200, r.text
    return {k["id"] for k in r.json()["keys"]}


def test_an_api_key_cannot_manage_keys(client):
    ro = _make(client, "ann-token", read_only=True)
    headers = {"X-API-Key": ro["api_key"]}
    assert client.post("/api/auth/keys", json={"name": "w", "is_read_only": False}, headers=headers).status_code == 401
    assert client.get("/api/auth/keys", headers=headers).status_code == 401
    assert client.post(f"/api/auth/keys/{ro['key_info']['id']}/revoke", headers=headers).status_code == 401
    assert client.delete(f"/api/auth/keys/{ro['key_info']['id']}", headers=headers).status_code == 401


def test_members_see_only_their_own_keys(client):
    a = _make(client, "ann-token")["key_info"]["id"]
    b = _make(client, "bob-token")["key_info"]["id"]
    assert _ids(client, "ann-token") == {a}
    assert _ids(client, "bob-token") == {b}
    assert _ids(client, "admin-token") == {a, b}


def test_members_cannot_revoke_or_delete_someone_elses_key(client):
    b = _make(client, "bob-token")["key_info"]["id"]
    assert client.post(f"/api/auth/keys/{b}/revoke", headers=_as("ann-token")).status_code == 404
    assert client.delete(f"/api/auth/keys/{b}", headers=_as("ann-token")).status_code == 404
    assert pg_api_keys.get_api_key(b)["is_active"] is True
    assert client.post(f"/api/auth/keys/{b}/revoke", headers=_as("bob-token")).status_code == 200
    assert pg_api_keys.get_api_key(b)["is_active"] is False


def test_keys_without_an_owner_are_for_admins_only(client):
    legacy = pg_api_keys.create_api_key(name="old")  # made before owners were recorded
    assert legacy["id"] not in _ids(client, "ann-token")
    assert client.post(f"/api/auth/keys/{legacy['id']}/revoke", headers=_as("ann-token")).status_code == 404
    assert legacy["id"] in _ids(client, "admin-token")
    assert client.delete(f"/api/auth/keys/{legacy['id']}", headers=_as("admin-token")).status_code == 200


def test_keys_without_an_owner_still_work(client):
    legacy = pg_api_keys.create_api_key(name="old")
    assert pg_api_keys.validate_api_key(legacy["key"]) is not None
