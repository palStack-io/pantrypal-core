"""Two old gateway routes that could never be reached as written.

- DELETE /api/shopping-list/clear-checked was declared after DELETE /api/shopping-list/{item_id} (an int), so the web
  app's "Clear checked" button hit the int route and got 422.
- DELETE /api/users/{user_id} took an int while user ids are UUID strings, so it always answered 422. Nothing calls it;
  admins delete people through DELETE /api/admin/users/{user_id}.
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


def test_users_route_with_an_int_id_is_gone(client):
    r = client.delete("/api/users/7f1c2a9e-1111-4c3b-9a7d-0a1b2c3d4e5f", headers=HEADERS)
    assert r.status_code in (404, 405), r.text
