"""Characterisation tests: every route of the inventory service once, with the shape of its answer.

Written against the single-file app/main.py so that splitting it into modules (models, schemas,
routes) can be checked to change nothing. They pin today's behaviour, including its quirks.
"""
from datetime import date, timedelta

import pytest

from app import main

ITEM_KEYS = {"id", "barcode", "name", "brand", "image_url", "category", "location", "quantity", "expiry_date",
             "notes", "manually_added", "qr_label_generated", "added_date", "updated_date", "picture_key",
             "unit", "package_quantity", "package_unit", "date_kind", "date_source", "foodkeeper_id", "opened_on",
             "frozen_on", "undo_action", "picture_hidden"}
SHOP_KEYS = {"id", "name", "brand", "category", "quantity", "notes", "checked", "inventory_item_id", "added_date",
             "updated_date", "checked_date",
             "store_id", "aisle", "aisle_set", "client_id"}   # store aisles and offline adds (catch-up Task 11)


def _item(client, **fields):
    body = {"name": "Milk", "location": "Fridge", "quantity": 2, **fields}
    r = client.post("/items", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def _shop(client, **fields):
    r = client.post("/shopping-list", json={"name": "Eggs", **fields})
    assert r.status_code == 200, r.text
    return r.json()


# ---------------------------------------------------------------- health and the internal token

def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert set(r.json()) == {"status", "service", "timestamp"}
    assert r.json()["status"] == "healthy" and r.json()["service"] == "inventory-service"


def test_internal_token_guards_every_route_but_health(client, monkeypatch):
    monkeypatch.setattr(main, "INTERNAL_SERVICE_TOKEN", "t0ken")
    assert client.get("/health").status_code == 200
    assert client.get("/items").status_code == 403
    assert client.get("/items", headers={"X-Internal-Token": "wrong"}).status_code == 403
    assert client.get("/items", headers={"X-Internal-Token": "t0ken"}).status_code == 200


# ---------------------------------------------------------------- items

def test_create_item_returns_the_item_and_auto_categorises(client):
    item = _item(client)
    assert set(item) == ITEM_KEYS
    assert item["name"] == "Milk" and item["category"] == "Dairy" and item["quantity"] == 2
    assert item["manually_added"] is False and item["qr_label_generated"] is False


def test_create_item_keeps_a_given_category(client):
    assert _item(client, category="Snacks")["category"] == "Snacks"


def test_create_item_without_name_is_422(client):
    assert client.post("/items", json={"quantity": 1}).status_code == 422


def test_list_items_empty_and_plain(client):
    assert client.get("/items").json() == []
    _item(client)
    body = client.get("/items").json()
    assert isinstance(body, list) and len(body) == 1 and set(body[0]) == ITEM_KEYS


def test_list_items_paged(client):
    for n in range(3):
        _item(client, name=f"Item {n}")
    r = client.get("/items", params={"limit": 2, "offset": 1})
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"items", "total", "limit", "offset"} and set(body["items"][0]) == ITEM_KEYS
    assert body["total"] == 3 and body["limit"] == 2 and body["offset"] == 1 and len(body["items"]) == 2


def test_list_items_filters_by_location_and_search(client):
    _item(client, name="Milk", location="Fridge")
    _item(client, name="Rice", location="Pantry", brand="Uncle")
    assert [i["name"] for i in client.get("/items", params={"location": "Pantry"}).json()] == ["Rice"]
    assert [i["name"] for i in client.get("/items", params={"search": "uncl"}).json()] == ["Rice"]


def test_expiring_items(client):
    soon = (date.today() + timedelta(days=3)).isoformat()
    later = (date.today() + timedelta(days=30)).isoformat()
    _item(client, name="Later", expiry_date=later)      # added first: the order must come from the dates
    _item(client, name="Soon", expiry_date=soon)
    _item(client, name="Undated")
    r = client.get("/items/expiring")
    assert r.status_code == 200 and [i["name"] for i in r.json()] == ["Soon"] and set(r.json()[0]) == ITEM_KEYS
    assert [i["name"] for i in client.get("/items/expiring", params={"days": 60}).json()] == ["Soon", "Later"]


def test_get_update_delete_item(client):
    item = _item(client)
    got = client.get(f"/items/{item['id']}")
    assert got.status_code == 200 and set(got.json()) == ITEM_KEYS
    upd = client.put(f"/items/{item['id']}", json={"quantity": 5, "qr_label_generated": True})
    assert upd.status_code == 200 and upd.json()["quantity"] == 5 and upd.json()["qr_label_generated"] is True
    dele = client.delete(f"/items/{item['id']}")
    assert dele.status_code == 200 and dele.json() == {"message": "Item deleted successfully", "id": item["id"]}
    assert client.get(f"/items/{item['id']}").status_code == 404


@pytest.mark.parametrize("method", ["get", "put", "delete"])
def test_missing_item_is_404(client, method):
    kwargs = {"json": {"quantity": 1}} if method == "put" else {}
    r = getattr(client, method)("/items/999", **kwargs)
    assert r.status_code == 404 and r.json() == {"detail": "Item not found"}


# ---------------------------------------------------------------- locations

def test_locations_merge_seeded_and_in_use(client):
    _item(client, location="Camper")
    _item(client, location="Garage")                    # seeded and in use: listed once
    body = client.get("/locations").json()
    assert set(body) == {"locations", "count"} and body["count"] == len(body["locations"])
    by_name = {loc["name"]: loc for loc in body["locations"]}
    assert set(by_name["Camper"]) == {"id", "name", "emoji", "user_defined", "in_use"}
    assert by_name["Camper"]["id"] is None and by_name["Camper"]["user_defined"] is False and by_name["Camper"]["in_use"]
    assert by_name["Garage"]["user_defined"] is True and by_name["Garage"]["in_use"] is True
    assert by_name["Freezer"]["user_defined"] is True and by_name["Freezer"]["in_use"] is False
    assert [loc["name"] for loc in body["locations"]].count("Garage") == 1
    assert [loc["name"] for loc in body["locations"]] == sorted(by_name)


def test_create_and_delete_location(client):
    r = client.post("/locations", json={"name": "Shed", "emoji": "🛖"})
    assert r.status_code == 200 and set(r.json()) == {"id", "name", "emoji"}
    assert client.post("/locations", json={"name": "Shed"}).status_code == 409
    assert client.post("/locations", json={"name": "  "}).status_code == 400
    d = client.delete("/locations/Shed")
    assert d.status_code == 200 and d.json() == {"message": "Location deleted", "name": "Shed"}
    assert client.delete("/locations/Shed").status_code == 404


# ---------------------------------------------------------------- categories

def test_categories_seeded_in_order(client):
    cats = client.get("/categories").json()
    assert len(cats) == len(main.CATEGORIES_SEED) == 25
    assert set(cats[0]) == {"id", "name", "emoji", "sort_order", "user_defined"}
    assert cats[0]["name"] == "Produce" and cats[-1]["name"] == "Uncategorized"


def test_create_and_delete_category(client):
    r = client.post("/categories", json={"name": "Camping"})
    assert r.status_code == 200
    assert set(r.json()) == {"id", "name", "emoji", "sort_order", "user_defined"} and r.json()["name"] == "Camping"
    assert r.json()["user_defined"] is True and r.json()["sort_order"] == 26 and r.json()["emoji"] == "📦"
    assert client.post("/categories", json={"name": "Camping"}).status_code == 409
    assert client.post("/categories", json={}).status_code == 400
    assert client.delete(f"/categories/{r.json()['id']}").json() == {"message": "Category deleted", "id": r.json()["id"]}
    seeded = client.get("/categories").json()[0]["id"]
    assert client.delete(f"/categories/{seeded}").status_code == 404   # built-in categories stay


# ---------------------------------------------------------------- stats and export

def test_stats_empty_and_with_items(client):
    keys = {"total_items", "total_quantity", "locations_count", "categories_count", "expiring_soon",
            "manually_added_count"}
    empty = client.get("/stats").json()
    assert set(empty) == keys and all(v == 0 for v in empty.values())
    _item(client, expiry_date=date.today().isoformat(), manually_added=True)
    _item(client, name="Rice", location="Pantry", quantity=3)
    s = client.get("/stats").json()
    assert s == {"total_items": 2, "total_quantity": 5, "locations_count": 2, "categories_count": 2,
                 "expiring_soon": 1, "manually_added_count": 1}


def test_export_csv(client):
    _item(client, notes='says "hi", twice')
    r = client.get("/export/csv")
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    assert r.headers["content-disposition"].startswith("attachment; filename=pantrypal_export_")
    lines = r.text.splitlines()
    assert lines[0] == "Name,Barcode,Quantity,Location,Category,Expiry Date,Added Date,Notes"
    assert lines[1].startswith("Milk,,2,Fridge,Dairy,,") and lines[1].endswith('"says ""hi"", twice"')


# ---------------------------------------------------------------- shopping list

def test_shopping_create_list_get(client):
    s = _shop(client)
    assert set(s) == SHOP_KEYS and s["checked"] is False and s["category"] == "Uncategorized"
    assert [x["id"] for x in client.get("/shopping-list").json()] == [s["id"]]
    assert set(client.get(f"/shopping-list/{s['id']}").json()) == SHOP_KEYS
    assert client.get("/shopping-list/999").status_code == 404


def test_shopping_check_sets_and_clears_checked_date(client):
    s = _shop(client)
    resp = client.put(f"/shopping-list/{s['id']}", json={"checked": True})
    assert resp.status_code == 200 and set(resp.json()) == SHOP_KEYS
    on = resp.json()
    assert on["checked"] is True and on["checked_date"] is not None
    assert client.get("/shopping-list").json() == []
    assert len(client.get("/shopping-list", params={"include_checked": True}).json()) == 1
    off = client.put(f"/shopping-list/{s['id']}", json={"checked": False}).json()
    assert off["checked"] is False and off["checked_date"] is None
    assert client.put("/shopping-list/999", json={"checked": True}).status_code == 404


def test_shopping_clear_checked_is_not_taken_for_an_id(client):
    a, b = _shop(client, name="A"), _shop(client, name="B")
    client.put(f"/shopping-list/{a['id']}", json={"checked": True})
    r = client.delete("/shopping-list/clear-checked")
    assert r.status_code == 200 and r.json() == {"message": "Cleared 1 checked items", "deleted_count": 1}
    assert [x["id"] for x in client.get("/shopping-list", params={"include_checked": True}).json()] == [b["id"]]


def test_shopping_delete(client):
    s = _shop(client)
    r = client.delete(f"/shopping-list/{s['id']}")
    assert r.json() == {"message": "Shopping list item deleted successfully", "id": s["id"]}
    assert client.delete(f"/shopping-list/{s['id']}").status_code == 404


def test_shopping_from_inventory_adds_then_counts_up(client):
    item = _item(client)
    r = client.post(f"/shopping-list/from-inventory/{item['id']}")
    assert r.status_code == 200 and set(r.json()) == SHOP_KEYS
    first = r.json()
    assert first["inventory_item_id"] == item["id"] and first["quantity"] == 1
    assert first["notes"] == "From inventory: Fridge"
    again = client.post(f"/shopping-list/from-inventory/{item['id']}").json()
    assert again["id"] == first["id"] and again["quantity"] == 2
    assert client.post("/shopping-list/from-inventory/999").status_code == 404


def test_add_checked_to_inventory(client):
    assert client.post("/shopping-list/add-checked-to-inventory").json() == {
        "message": "No checked items to add", "added_count": 0}
    s = _shop(client, name="Flour", quantity=2)
    keep = _shop(client, name="Salt")                   # not checked: stays on the list
    client.put(f"/shopping-list/{s['id']}", json={"checked": True})
    resp = client.post("/shopping-list/add-checked-to-inventory")
    assert resp.status_code == 200
    r = resp.json()
    assert r == {"message": "Added 1 items to inventory", "added_count": 1}
    items = client.get("/items").json()
    assert [(i["name"], i["quantity"], i["location"], i["manually_added"]) for i in items] == [
        ("Flour", 2, "Pantry", True)]    # was "Basement Pantry": not every home has one (catch-up Task 11)
    assert [x["id"] for x in client.get("/shopping-list", params={"include_checked": True}).json()] == [keep["id"]]
    client.put(f"/shopping-list/{keep['id']}", json={"checked": True})
    client.post("/shopping-list/add-checked-to-inventory", json={"location": "Fridge"})   # the caller's choice
    assert {i["name"]: i["location"] for i in client.get("/items").json()}["Salt"] == "Fridge"


def test_suggest_low_stock(client):
    _item(client, name="Low", quantity=1)
    _item(client, name="Plenty", quantity=9)
    _item(client, name="Expiring", quantity=9, expiry_date=date.today().isoformat())
    resp = client.post("/shopping-list/suggest-low-stock")
    assert resp.status_code == 200
    r = resp.json()
    assert r == {"message": "Added 2 items to shopping list", "added_count": 2}
    names = sorted(x["name"] for x in client.get("/shopping-list").json())
    assert names == ["Expiring", "Low"]
    assert client.post("/shopping-list/suggest-low-stock").json()["added_count"] == 0   # no duplicates


# ---------------------------------------------------------------- helpers the routes rely on

@pytest.mark.parametrize("name, category", [("Whole milk", "Dairy"), ("Shampoo", "Personal Care"),
                                            ("Dog kibble", "Pet Food"), ("Zzz unknown", "Uncategorized")])
def test_auto_categorize(name, category):
    assert main.auto_categorize(name) == category


def test_seeds_are_idempotent(session_factory):
    db = session_factory()
    try:
        main.seed_categories(db)
        main.seed_locations(db)
        assert db.query(main.CategoryDB).count() == 25
        assert db.query(main.LocationDB).count() == len(main.LOCATIONS_SEED)
    finally:
        db.close()


def test_demo_inventory_seeds_once(session_factory):
    db = session_factory()
    try:
        main.seed_demo_inventory(db)
        count = db.query(main.ItemDB).count()
        assert count == len(main.DEMO_INVENTORY_ITEMS) > 0
        main.seed_demo_inventory(db)                       # an install with items is left alone
        assert db.query(main.ItemDB).count() == count
    finally:
        db.close()


def test_backup_writes_the_csv_and_drops_old_files(session_factory, tmp_path, monkeypatch):
    import os
    import time

    from app import scheduler
    monkeypatch.setattr(scheduler, "BACKUP_PATH", str(tmp_path))
    old = tmp_path / "pantrypal_backup_2000-01-01_000000.csv"
    old.write_text("old")
    long_ago = time.time() - 60 * 60 * 24 * 365
    os.utime(old, (long_ago, long_ago))
    db = session_factory()
    try:
        scheduler.save_backup(db)
    finally:
        db.close()
    files = sorted(p.name for p in tmp_path.iterdir())
    assert len(files) == 1 and files[0].startswith("pantrypal_backup_") and files[0] != old.name
    assert (tmp_path / files[0]).read_text().startswith("Name,Barcode,Quantity")


def test_backup_scheduler_stays_off_by_default(monkeypatch):
    from app import scheduler
    started = []
    monkeypatch.setattr(scheduler, "BackgroundScheduler", lambda: started.append(1))
    monkeypatch.setattr(scheduler, "BACKUP_ENABLED", False)
    scheduler.start_backup_scheduler()
    assert started == []
