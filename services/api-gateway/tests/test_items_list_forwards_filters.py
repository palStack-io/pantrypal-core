"""GET /api/items passes category, expiry and sort on to the inventory service, so they filter the whole pantry."""
from fastapi.testclient import TestClient

from app import auth, main
from app.routes import items

USER = {"id": "u1", "username": "ann", "is_admin": False, "is_demo": False}


def test_filters_are_forwarded(monkeypatch):
    monkeypatch.setattr(auth, "validate_session", lambda t: USER if t == "t" else None)
    monkeypatch.setattr(auth, "AUTH_MODE", "full")
    seen = {}

    class Resp:
        def raise_for_status(self):
            pass

        def json(self):
            return []

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get(self, url, params=None, **k):
            seen.update(params or {})
            return Resp()

    monkeypatch.setattr(items.httpx, "AsyncClient", FakeClient)
    r = TestClient(main.app).get(
        "/api/items",
        params={"category": "Dairy", "expiry": "expiring", "sort": "expiry", "location": "Fridge", "limit": 5},
        headers={"Authorization": "Bearer t"},
    )
    assert r.status_code == 200, r.text
    assert seen == {"category": "Dairy", "expiry": "expiring", "sort": "expiry", "location": "Fridge", "limit": 5, "offset": 0}
