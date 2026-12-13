"""GET /api/items/stats answers with hosted's ItemStats shape, which the ported side nav and top bar read.

It must be reachable (not swallowed by /api/items/{item_id}, which takes an int) and reuse /api/stats' figures.
"""
import pytest
from fastapi.testclient import TestClient

from app import auth, main
from app.routes import misc

USER = {"id": "u1", "username": "ann", "is_admin": False, "is_demo": False}
ITEMS = [
    {"quantity": 2, "location": "Fridge", "category": "Dairy", "expiry_date": "2000-01-01", "manually_added": True},
    {"quantity": 1, "location": "Fridge", "category": None, "expiry_date": None},
    {"quantity": 3, "location": "Pantry", "category": "Dry", "expiry_date": "2999-01-01"},
    {"quantity": None, "location": None, "category": None, "expiry_date": None},   # an old row with no quantity
]


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(auth, "validate_session", lambda t: USER if t == "t" else None)
    monkeypatch.setattr(auth, "AUTH_MODE", "full")

    class Resp:
        def __init__(self, data):
            self._d = data
            self.is_success = True

        def raise_for_status(self):
            pass

        def json(self):
            return self._d

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get(self, url, **k):
            return Resp(ITEMS if url.endswith("/items") else [{"name": "x"}])

    monkeypatch.setattr(misc.httpx, "AsyncClient", FakeClient)
    return TestClient(main.app)


def test_item_stats_has_hosted_shape(client):
    r = client.get("/api/items/stats", headers={"Authorization": "Bearer t"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["total"] == 4 and body["total_quantity"] == 6
    assert body["expired"] == 1 and body["no_date"] == 2 and body["fresh"] == 1 and body["expiring_soon"] == 0
    assert body["manually_added"] == 1
    assert body["locations"][0] == {"name": "Fridge", "count": 2}
    assert {c["name"] for c in body["categories"]} == {"Dairy", "Dry"}


def test_item_stats_needs_sign_in(client):
    assert client.get("/api/items/stats").status_code == 401


def test_stats_for_an_empty_pantry_are_all_zero(client):
    saved = list(ITEMS)
    ITEMS.clear()
    try:
        body = client.get("/api/items/stats", headers={"Authorization": "Bearer t"}).json()
    finally:
        ITEMS.extend(saved)
    assert body == {"total": 0, "expiring_soon": 0, "expired": 0, "fresh": 0, "no_date": 0, "total_quantity": 0,
                    "manually_added": 0, "locations": [], "categories": []}
