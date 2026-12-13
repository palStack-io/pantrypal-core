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
    assert prices == [{"item_id": 11, "name": "Greek yogurt", "barcode": None, "store": "Corner shop", "source": "typed",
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


def test_manual_add_and_edit_keep_amounts_and_date_fields(fake):
    calls, answers, client = fake
    answers[("POST", "/items")] = Resp(200, {"id": 3})
    body = {"name": "Greek yogurt", "category": "Dairy", "location": "Refrigerator", "unit": "cup", "package_quantity": 500,
            "package_unit": "g", "expiry_date": "2027-01-02", "date_kind": "best_before", "date_source": "estimate",
            "foodkeeper_id": 33}
    assert client.post("/api/items/manual", json=body, headers=H).status_code == 200
    sent = next(c for c in calls if c[0] == "POST" and c[1].endswith("/items"))[2]
    assert sent["unit"] == "cup" and sent["package_quantity"] == 500 and sent["package_unit"] == "g"
    assert sent["date_kind"] == "best_before" and sent["date_source"] == "estimate" and sent["foodkeeper_id"] == 33
    # a typed date with no source says it was typed; a FoodKeeper id without an estimate is dropped
    client.post("/api/items/manual", json={"name": "Rice", "expiry_date": "2027-05-01", "foodkeeper_id": 9}, headers=H)
    sent = [c for c in calls if c[0] == "POST" and c[1].endswith("/items")][-1][2]
    assert sent["date_source"] == "typed" and sent["foodkeeper_id"] is None
    answers[("PUT", "/items/3")] = Resp(200, {"id": 3})
    client.put("/api/items/3", json={"expiry_date": "2027-02-01", "date_source": "typed", "date_kind": "use_by", "unit": "jar"}, headers=H)
    put = next(c for c in calls if c[0] == "PUT")[2]
    assert put == {"expiry_date": "2027-02-01", "date_source": "typed", "date_kind": "use_by", "unit": "jar"}


def test_a_barcode_add_takes_an_about_date_only_when_asked(fake):
    calls, answers, client = fake
    answers[("GET", "/lookup/")] = Resp(200, {"name": "Greek Yogurt", "category": "Dairy", "found": True})
    answers[("GET", "/items/date-estimate")] = Resp(200, {"estimate": {"expiry_date": "2027-01-05", "product": {"id": 33}}})
    answers[("POST", "/items")] = Resp(200, {"id": 4})
    r = client.post("/api/items", json={"barcode": "123", "location": "Refrigerator", "accept_estimate": True}, headers=H).json()
    sent = [c for c in calls if c[0] == "POST" and c[1].endswith("/items")][-1][2]
    assert sent["expiry_date"] == "2027-01-05" and sent["date_source"] == "estimate" and sent["foodkeeper_id"] == 33
    assert r["date_estimate"]["product"]["id"] == 33
    client.post("/api/items", json={"barcode": "123", "location": "Refrigerator"}, headers=H)
    sent = [c for c in calls if c[0] == "POST" and c[1].endswith("/items")][-1][2]
    assert sent["expiry_date"] is None and sent["date_source"] is None


def test_topping_up_keeps_the_sooner_date(fake):
    calls, answers, client = fake
    answers[("GET", "/items/5")] = Resp(200, {"id": 5, "quantity": 1, "expiry_date": "2027-01-01"})
    answers[("PUT", "/items/5")] = Resp(200, {"id": 5})
    client.post("/api/inventory/scan-receipt/confirm", json={"items": [
        {"name": "Milk", "action": "merge", "merge_target_id": 5, "quantity": 1, "expiry_date": "2027-03-01"}]}, headers=H)
    put = [c for c in calls if c[0] == "PUT"][-1][2]
    assert put == {"quantity": 2}            # the later date does not replace the sooner one
    client.post("/api/inventory/scan-receipt/confirm", json={"items": [
        {"name": "Milk", "action": "merge", "merge_target_id": 5, "quantity": 1, "expiry_date": "2026-12-20", "date_kind": "use_by"}]}, headers=H)
    put = [c for c in calls if c[0] == "PUT"][-1][2]
    assert put["expiry_date"] == "2026-12-20" and put["date_kind"] == "use_by" and put["date_source"] == "typed"


def test_an_empty_date_means_no_date_on_add_and_edit(fake):
    """The forms send expiry_date "" for an undated item; that used to reach the inventory service and answer 500."""
    calls, answers, client = fake
    answers[("POST", "/items")] = Resp(200, {"id": 3})
    assert client.post("/api/items/manual", json={"name": "No date", "expiry_date": "", "date_source": "estimate",
                                                  "foodkeeper_id": 4}, headers=H).status_code == 200
    sent = [c for c in calls if c[0] == "POST" and c[1].endswith("/items")][-1][2]
    assert sent["expiry_date"] is None and sent["date_source"] is None and sent["foodkeeper_id"] is None
    answers[("PUT", "/items/3")] = Resp(200, {"id": 3})
    client.put("/api/items/3", json={"expiry_date": "", "date_source": "typed"}, headers=H)
    put = [c for c in calls if c[0] == "PUT"][-1][2]
    assert put["expiry_date"] is None
