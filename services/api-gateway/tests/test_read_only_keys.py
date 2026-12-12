"""A read-only API key can only read, on every route."""
import pytest
from fastapi.testclient import TestClient

from app import auth, main


@pytest.mark.parametrize("path", ["/api/recipes/123", "/api/meal-plan/entries/1", "/api/shopping-list/suggest-low-stock"])
def test_read_only_key_cannot_write_anywhere(monkeypatch, path):
    monkeypatch.setattr(auth, "AUTH_MODE", "full")
    monkeypatch.setattr(auth, "validate_session", lambda t: None)
    monkeypatch.setattr(auth, "validate_api_key", lambda k: {"id": "k1", "name": "ha", "is_read_only": True})
    client = TestClient(main.app)
    for method in ("post", "put", "patch", "delete"):
        r = getattr(client, method)(path, headers={"X-API-Key": "k"})
        assert r.status_code in (403, 405), (method, path, r.status_code)
    assert client.post(path, headers={"X-API-Key": "k"}).status_code in (403, 405)


def test_read_only_key_can_still_read(monkeypatch):
    monkeypatch.setattr(auth, "AUTH_MODE", "full")
    monkeypatch.setattr(auth, "validate_session", lambda t: None)
    monkeypatch.setattr(auth, "validate_api_key", lambda k: {"id": "k1", "name": "ha", "is_read_only": True})
    import asyncio
    from starlette.requests import Request
    req = Request({"type": "http", "method": "GET", "path": "/", "headers": [], "client": ("172.18.0.5", 1)})
    assert asyncio.run(auth.get_current_auth(req, "k", None, None))["type"] == "api_key"
