"""Gateway shopping stores, aisles, offline adds and prices by store (catch-up Task 11)."""
import httpx
import pytest
from fastapi.testclient import TestClient

from app import auth, main

USER = {"id": "u1", "username": "ann", "is_admin": False, "is_demo": False}
H = {"Authorization": "Bearer t"}
URL = "http://inv"


def resp(status, data):
    return httpx.Response(status, json=data, request=httpx.Request("GET", URL))


@pytest.fixture
def fake(monkeypatch):
    calls, answers = [], {}

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def request(self, m, url, **k):
            calls.append((m, url.split(":8001")[-1], k.get("json"), k.get("params")))
            for (mm, frag), a in answers.items():
                if mm == m and frag in url:
                    if isinstance(a, Exception):
                        raise a
                    return a
            return resp(200, {})

        async def get(self, url, **k):
            return await self.request("GET", url, **k)

        async def post(self, url, **k):
            return await self.request("POST", url, **k)

        async def put(self, url, **k):
            return await self.request("PUT", url, **k)

        async def delete(self, url, **k):
            return await self.request("DELETE", url, **k)

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    monkeypatch.setattr(auth, "validate_session", lambda t: USER if t == "t" else None)
    monkeypatch.setattr(auth, "AUTH_MODE", "full")
    return calls, answers, TestClient(main.app)


def test_stores_pass_through_and_refusals_keep_their_reason(fake):
    calls, answers, client = fake
    answers[("POST", "/shopping-stores")] = resp(409, {"detail": "store_exists"})
    r = client.post("/api/shopping-stores", json={"name": "Costco"}, headers=H)
    assert r.status_code == 409 and r.json()["detail"] == "store_exists"
    answers[("PATCH", "/shopping-stores/4")] = resp(200, {"id": 4, "name": "Aldi"})
    assert client.patch("/api/shopping-stores/4", json={"name": "Aldi"}, headers=H).json()["name"] == "Aldi"
    answers[("DELETE", "/shopping-stores/9")] = resp(404, {"detail": "not_found"})
    assert client.delete("/api/shopping-stores/9", headers=H).status_code == 404


def test_stores_answer_503_when_the_service_is_down(fake):
    calls, answers, client = fake
    answers[("GET", "/shopping-stores")] = httpx.ConnectError("down")
    assert client.get("/api/shopping-stores", headers=H).status_code == 503


def test_an_unknown_aisle_is_refused_with_its_reason(fake):
    calls, answers, client = fake
    answers[("POST", "/shopping-list")] = resp(422, {"detail": "unknown_aisle"})
    r = client.post("/api/shopping-list", json={"name": "Milk", "aisle": "aisle 9"}, headers=H)
    assert r.status_code == 422 and r.json()["detail"] == "unknown_aisle"


def test_an_offline_add_passes_its_client_id(fake):
    calls, answers, client = fake
    client.post("/api/shopping-list", json={"name": "Milk", "client_id": "c-1", "store_id": 2}, headers=H)
    assert calls[-1][2] == {"name": "Milk", "client_id": "c-1", "store_id": 2}


def test_a_lost_connection_on_an_item_is_an_error_answer_not_a_crash(fake):
    calls, answers, client = fake
    answers[("PUT", "/shopping-list/3")] = httpx.ConnectError("down")
    assert client.put("/api/shopping-list/3", json={"checked": True}, headers=H).status_code == 500


def test_add_checked_forwards_only_the_location(fake):
    calls, answers, client = fake
    client.post("/api/shopping-list/add-checked-to-inventory", json={"location": "Fridge", "x": 1}, headers=H)
    assert calls[-1][2] == {"location": "Fridge"}
    client.post("/api/shopping-list/add-checked-to-inventory", headers=H)
    assert calls[-1][2] == {}


def test_prices_by_store(fake):
    calls, answers, client = fake
    assert client.get("/api/prices/by-store", headers=H).json() == {"stores": []}
    assert calls == []                                   # an empty name asks nobody
    answers[("GET", "/prices/by-store")] = resp(200, {"stores": [{"store": "Kroger", "unit_price_cents": 399}]})
    assert client.get("/api/prices/by-store", params={"name": "eggs"}, headers=H).json()["stores"][0]["store"] == "Kroger"
    answers[("GET", "/prices/by-store")] = httpx.ConnectError("down")
    assert client.get("/api/prices/by-store", params={"name": "eggs"}, headers=H).json() == {"stores": []}
    assert client.get("/api/prices/by-store", params={"name": "x" * 201}, headers=H).status_code == 422
