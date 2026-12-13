"""Gateway routes for item dates, estimates, prices and the reviewed-list confirm (catch-up Task 4).

The inventory service is replaced by a small fake that records what it was asked and answers like it.
"""
import httpx
import pytest
from fastapi.testclient import TestClient

from app import auth, main
from app.routes import inventory as inv_routes
from app.routes import items as item_routes

USER = {"id": "u1", "username": "ann", "is_admin": False, "is_demo": False}
H = {"Authorization": "Bearer t"}


class Resp:
    def __init__(self, status, data):
        self.status_code, self._d = status, data

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError("x", request=None, response=None)

    def json(self):
        return self._d


@pytest.fixture
def fake(monkeypatch):
    calls = []
    answers = {}

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def _do(self, method, url, **k):
            calls.append((method, url.split(":8001")[-1], k.get("json"), k.get("params")))
            for (m, frag), ans in answers.items():
                if m == method and frag in url:
                    if isinstance(ans, Exception):
                        raise ans
                    return ans
            return Resp(200, {})

        async def get(self, url, **k):
            return await self._do("GET", url, **k)

        async def post(self, url, **k):
            return await self._do("POST", url, **k)

        async def put(self, url, **k):
            return await self._do("PUT", url, **k)

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    monkeypatch.setattr(auth, "validate_session", lambda t: USER if t == "t" else None)
    monkeypatch.setattr(auth, "AUTH_MODE", "full")
    return calls, answers, TestClient(main.app)


def test_opened_passes_the_refusal_reason_through(fake):
    calls, answers, client = fake
    answers[("POST", "/items/7/opened")] = Resp(409, {"detail": "already_opened"})
    r = client.post("/api/items/7/opened", headers=H)
    assert r.status_code == 409 and r.json()["detail"] == "already_opened"
    answers[("POST", "/items/7/frozen")] = Resp(200, {"item": {"id": 7}, "date_changed": True, "keep_in_fridge": False})
    assert client.post("/api/items/7/frozen", headers=H).json()["date_changed"] is True


def test_estimates_never_fail_the_list(fake):
    calls, answers, client = fake
    answers[("POST", "/items/estimates")] = httpx.ConnectError("down")
    r = client.post("/api/items/estimates", json={"lines": [{"name": "Milk"}, {"name": "Eggs"}]}, headers=H)
    assert r.status_code == 200 and r.json() == {"lines": [{"price": None, "date": None}] * 2}


def test_date_estimate_is_null_when_the_service_is_slow(fake):
    calls, answers, client = fake
    answers[("GET", "/items/date-estimate")] = httpx.ReadTimeout("slow")
    assert client.get("/api/items/date-estimate", params={"name": "Milk"}, headers=H).json() == {"estimate": None}


def test_confirm_adds_merges_and_records_prices(fake):
    calls, answers, client = fake
    answers[("POST", "/items/bulk")] = Resp(201, [{"id": 11}])
    answers[("GET", "/items/5")] = Resp(200, {"id": 5, "quantity": 2})
    answers[("PUT", "/items/5")] = Resp(200, {"id": 5})
    body = {"store_name": "Corner shop", "items": [
        {"name": "Greek yogurt", "action": "add", "expiry_date": "2027-01-02", "date_source": "estimate",
         "foodkeeper_id": 33, "line_total_cents": 499},
        {"name": "Milk", "action": "merge", "merge_target_id": 5, "quantity": 1},
    ]}
    r = client.post("/api/inventory/scan-receipt/confirm", json=body, headers=H)
    assert r.status_code == 200 and r.json() == {"added": 1, "merged": 1, "item_ids": ["11", "5"]}
    bulk = next(c for c in calls if c[1].endswith("/items/bulk"))[2]["items"][0]
    assert bulk["date_source"] == "estimate" and bulk["foodkeeper_id"] == 33 and bulk["manually_added"] is True
    put = next(c for c in calls if c[0] == "PUT")[2]
    assert put["quantity"] == 3
    prices = next(c for c in calls if c[1].endswith("/prices"))[2]["prices"]
    assert prices == [{"item_id": 11, "name": "Greek yogurt", "store": "Corner shop", "source": "typed",
                       "line_total_cents": 499, "quantity": 1}]


def test_confirm_needs_sign_in(fake):
    calls, answers, client = fake
    assert client.post("/api/inventory/scan-receipt/confirm", json={"items": []}).status_code == 401


def test_a_typed_price_goes_against_the_item(fake):
    calls, answers, client = fake
    answers[("GET", "/items/9")] = Resp(200, {"id": 9, "name": "Rice", "barcode": None})
    answers[("POST", "/prices")] = Resp(201, {"recorded": 1})
    r = client.post("/api/items/9/price", json={"unit_price_cents": 250}, headers=H)
    assert r.status_code == 201 and r.json() == {"recorded": 1}
    sent = next(c for c in calls if c[1].endswith("/prices"))[2]["prices"][0]
    assert sent["item_id"] == 9 and sent["source"] == "typed" and sent["unit_price_cents"] == 250
