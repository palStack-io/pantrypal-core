"""POST /api/recipes/import-url (catch-up Task 9): answers, refusals and the per-caller rate limit."""
import pytest
from fastapi.testclient import TestClient

from app import auth, main

USER = {"id": "u1", "username": "ann", "is_admin": False, "is_demo": False}
H = {"Authorization": "Bearer t"}


@pytest.fixture
def client(monkeypatch):
    from app.gateway_common import limiter
    monkeypatch.setattr(limiter, "enabled", False)
    monkeypatch.setattr(auth, "validate_session", lambda t: USER if t == "t" else None)
    monkeypatch.setattr(auth, "AUTH_MODE", "full")
    from types import SimpleNamespace
    main.app.dependency_overrides[auth.get_current_user] = lambda: SimpleNamespace(id="u1", username="ann", is_admin=False)
    yield TestClient(main.app)
    main.app.dependency_overrides.pop(auth.get_current_user, None)


def _crawler(monkeypatch, result=None, error=None):
    from app.services import recipe_crawler

    async def fake(url):
        if error:
            raise error
        return result
    monkeypatch.setattr(recipe_crawler, "import_from_url", fake)


def test_a_readable_page_is_a_draft_not_saved(client, monkeypatch):
    _crawler(monkeypatch, result={"name": "Soup", "ingredients": ["1 onion"], "instructions": ["Cook."]})
    r = client.post("/api/recipes/import-url", json={"url": "https://example.com/soup"}, headers=H)
    assert r.status_code == 200 and r.json() == {"draft": {"name": "Soup", "ingredients": ["1 onion"], "instructions": ["Cook."]}, "confirmed": False}


def test_an_unreadable_page_says_add_it_by_hand(client, monkeypatch):
    from app.services.recipe_crawler import UNREADABLE, UnreadablePage
    _crawler(monkeypatch, error=UnreadablePage(UNREADABLE))
    r = client.post("/api/recipes/import-url", json={"url": "https://example.com/post"}, headers=H)
    assert r.status_code == 422 and r.json()["detail"] == UNREADABLE


def test_a_private_address_is_refused(client):
    r = client.post("/api/recipes/import-url", json={"url": "http://192.168.1.10/recipe"}, headers=H)
    assert r.status_code == 422 and "public web address" in r.json()["detail"]


def test_signed_out_is_refused(monkeypatch):
    monkeypatch.setattr(auth, "AUTH_MODE", "full")
    assert TestClient(main.app).post("/api/recipes/import-url", json={"url": "https://example.com"}).status_code == 401


def test_url_import_is_rate_limited():
    from app.gateway_common import limiter
    limits = limiter._route_limits.get("app.routes.recipes.import_recipe_from_url", [])
    assert limits, "POST /api/recipes/import-url lost its rate limit"


def test_features_say_url_import_without_ai(client):
    f = client.get("/api/features", headers=H).json()
    assert f["url_import"] is True and f["url_import_ai"] is False


def test_the_rate_limit_counts_the_account_not_the_credential():
    from types import SimpleNamespace
    from starlette.requests import Request
    from app.routes.recipes import _per_caller_key
    req = Request({"type": "http", "headers": [(b"authorization", b"Bearer anything")], "client": ("1.2.3.4", 1)})
    req.state.pp_caller = "u1"
    assert _per_caller_key(req) == "user:u1"
    other = Request({"type": "http", "headers": [(b"authorization", b"Bearer something-else")], "client": ("1.2.3.4", 1)})
    other.state.pp_caller = "u1"
    assert _per_caller_key(other) == "user:u1"



def test_api_key_callers_get_their_own_allowance():
    import asyncio
    from types import SimpleNamespace
    from starlette.requests import Request
    from app.routes.recipes import _per_caller_key, _remember_caller
    default = SimpleNamespace(id="default-user-001")
    keys = []
    for key_id in ("k1", "k2"):
        req = Request({"type": "http", "headers": [], "client": ("1.2.3.4", 1)})
        asyncio.run(_remember_caller(req, current_user=default, auth={"type": "api_key", "id": key_id}))
        keys.append(_per_caller_key(req))
    assert keys == ["user:key-k1", "user:key-k2"]
    req = Request({"type": "http", "headers": [], "client": ("1.2.3.4", 1)})
    asyncio.run(_remember_caller(req, current_user=default, auth={"type": "trusted_network"}))
    assert _per_caller_key(req) == "ip:1.2.3.4"
