"""Old gateway routes that could never be reached as written.

- DELETE /api/shopping-list/clear-checked was declared after DELETE /api/shopping-list/{item_id} (an int), so the web
  app's "Clear checked" button hit the int route and got 422.
"""
import pytest
from fastapi.testclient import TestClient

from app import auth, main
from app.routes import shopping

ADMIN = {"id": "adm", "username": "admin", "is_admin": True, "is_demo": False}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(auth, "validate_session", lambda t: ADMIN if t == "admin-token" else None)
    monkeypatch.setattr(auth, "AUTH_MODE", "full")
    return TestClient(main.app)


HEADERS = {"Authorization": "Bearer admin-token"}


def test_clear_checked_route_is_reached(client, monkeypatch):
    calls = []

    class FakeResponse:
        def raise_for_status(self):
            pass

        def json(self):
            return {"deleted": 2}

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def delete(self, url, **k):
            calls.append(url)
            return FakeResponse()

    monkeypatch.setattr(shopping.httpx, "AsyncClient", FakeClient)
    r = client.delete("/api/shopping-list/clear-checked", headers=HEADERS)
    assert r.status_code == 200, r.text
    assert calls and calls[0].endswith("/shopping-list/clear-checked")

