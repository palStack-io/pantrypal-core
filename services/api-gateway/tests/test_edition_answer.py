"""Core tells the phone app what kind of server it is and what it may show.

The phone app is one binary for hosted and Core servers. It reads /api/auth/status for the edition and /api/features
for what to show. The key set below is copied from hosted's build_features_payload (pantrypal_premium 6d1214c), so a
drift between the two editions shows up here.
"""
import pytest
from fastapi.testclient import TestClient

from app import auth, main

USER = {"id": "u1", "username": "ann", "is_admin": False, "is_demo": False}

HOSTED_FEATURE_KEYS = {
    "ai_recipes", "quota_mode", "ai_generations_remaining", "quota_limit", "quota_contact",
    "recipe_management", "url_import", "url_import_ai", "community_share",
}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(auth, "validate_session", lambda t: USER if t == "t" else None)
    monkeypatch.setattr(auth, "AUTH_MODE", "full")
    return TestClient(main.app)


def test_auth_status_reports_core_edition(client):
    body = client.get("/api/auth/status").json()
    assert body["server_edition"] == "core"
    assert body["api_version"] == 1


def test_features_keys_match_hosted(client):
    r = client.get("/api/features", headers={"Authorization": "Bearer t"})
    assert r.status_code == 200, r.text
    assert set(r.json()) == HOSTED_FEATURE_KEYS


def test_features_never_offer_ai_or_community(client):
    f = client.get("/api/features", headers={"Authorization": "Bearer t"}).json()
    assert f["ai_recipes"] is False and f["url_import_ai"] is False and f["community_share"] is False
    assert f["quota_mode"] == "blocked" and f["ai_generations_remaining"] == 0 and f["quota_limit"] == 0
    assert f["quota_contact"] is None
    # Recipes by hand and import from a link come to Core later in the catch-up (Tasks 7 and 9).
    assert f["recipe_management"] is True and f["url_import"] is True   # by hand (Task 7), from a link (Task 9)


def test_features_requires_auth(client):
    assert client.get("/api/features").status_code == 401


def test_demo_accounts_carry_a_label_for_the_phone_app(client, monkeypatch):
    monkeypatch.setenv("DEMO_MODE", "true")
    accounts = client.get("/api/auth/status").json()["demo_accounts"]
    assert accounts and all(a.get("label") for a in accounts)
