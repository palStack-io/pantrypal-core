"""FoodKeeper dates (research wave 4, roadmap 5f): the conservative match, and Opened it / Moved to the freezer / undo."""
from datetime import date, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import foodkeeper as FK
from app import item_dates as D
from app.models import Base, ItemDB

TODAY = date(2026, 10, 22)


def test_the_data_records_where_it_came_from():
    m = FK.meta()
    assert m["data_version"] == 128 and "CC0" in m["source"]
    assert m["sha256_en"].startswith("037df0d3") and m["sha256_es"].startswith("2a25209e")


@pytest.mark.parametrize("name,category,location,product,days", [
    ("Greek Yogurt", "Dairy", "Refrigerator", 33, [7, 14]),
    ("Eggs", "Dairy", "Refrigerator", 21, [21, 35]),
    ("Chicken Breast", "Meat & Seafood", "Refrigerator", 117, [1, 2]),
    ("Sweet Potatoes", "Produce", "Counter", 422, [14, 21]),     # not "Potatoes": the longer name wins
    ("Penne Pasta", "Pasta & Grains", "Pantry", None, [730, 730]),
    ("Ice Cream", "Frozen", "Freezer", None, [180, 180]),
    ("Large Eggs 12 ct", "Dairy", "Refrigerator", 21, [21, 35]),               # sizes and plain words drop out
    ("Boneless Skinless Chicken Breasts", "Meat & Seafood", "Refrigerator", 117, [1, 2]),
    ("Shredded Cheese", "Dairy", "Refrigerator", 5, [30, 30]),                 # the product itself is shredded
    ("Frozen Vegetables Mix", "Frozen", "Freezer", None, [300, 540]),         # the category says frozen
    ("White Bread", "Bakery", "Counter", 195, [14, 18]),                       # "white" is the alias's own word
    # 2026-12-08 aliases: each was a tie or never appeared by name
    ("Ground Beef", "Meat & Seafood", "Refrigerator", 43, [1, 2]),
    ("Ground Beef", "Meat & Seafood", "Freezer", 43, [90, 120]),
    ("Ground Turkey", "Meat & Seafood", "Refrigerator", 115, [1, 2]),
    ("Heavy Cream", "Dairy", "Refrigerator", 14, [10, 10]),
    ("Heavy Cream", "Dairy", "Freezer", 14, [90, 120]),
    ("Half and Half", "Dairy", "Refrigerator", 13, [3, 4]),
    ("Bacon", "Meat & Seafood", "Refrigerator", 79, [7, 7]),
    ("Yellow Onions", "Produce", "Counter", 294, [30, 30]),
    ("Green Onions", "Produce", "Refrigerator", 295, [7, 7]),
    ("Organic Baby Spinach", "Produce", "Refrigerator", 291, [3, 7]),
    ("Lemons", "Produce", "Refrigerator", 256, [10, 21]),
    ("Quinoa", "Pasta & Grains", "Pantry", 425, [730, 1095]),
    ("Tuna", "Canned Goods", "Pantry", 618, [1095, 1095]),
    ("Turkey Bacon", "Meat & Seafood", "Refrigerator", 431, [14, 14]),        # its own product, not plain bacon
    ("Extra Virgin Olive Oil", "Oils & Vinegars", "Pantry", 227, [180, 360]),
    ("Vanilla Extract", "Baking", "Pantry", 530, [730, 730]),
    ("Black Pepper", "Spices", "Pantry", 469, [730, 730]),
    ("Italian Seasoning", "Spices", "Pantry", 233, [365, 730]),
    ("Sesame Oil", "Oils & Vinegars", "Pantry", 612, [730, 730]),             # its own row, not the generic oils
    ("Coconut Oil", "Oils & Vinegars", "Pantry", 454, [1095, 1095]),
    # the Frozen category falls back to the raw food's row, freezer time only
    ("Frozen Blueberries", "Frozen", "Freezer", 254, [240, 360]),
    ("Ground Turkey", "Frozen", "Freezer", 115, [90, 120]),
])
def test_a_clear_name_in_an_agreeing_category_gets_an_estimate(name, category, location, product, days):
    est = FK.estimate(name, category, location)
    assert est and est["days"] == days
    if product:
        assert est["product"]["id"] == product
    assert FK.estimated_date(est, TODAY) == TODAY + timedelta(days=days[0])     # the low end of the range


@pytest.mark.parametrize("name,category,location", [
    ("Eggs", "Snacks", "Pantry"),              # category disagrees
    ("Eggs", "Household", "Refrigerator"),     # no FoodKeeper category for Household
    ("Yogurt", "Dairy", "Garage shelf"),       # a place we do not know
    ("Eggs", "Dairy", "Freezer"),              # FoodKeeper: freezing not recommended, so no date
    ("Parmesan Cheese", "Dairy", "Refrigerator"),   # block and grated differ: a tie is no match
    ("Chickpeas", "Canned Goods", "Pantry"),   # not in FoodKeeper by that name
    # a word that makes it a different food (FoodKeeper: hard boiled 7 days, raw whites 2 to 4, shredded 30)
    ("Hard Boiled Eggs", "Dairy", "Refrigerator"),
    ("Liquid Egg Whites", "Dairy", "Refrigerator"),
    ("Egg Salad", "Dairy", "Refrigerator"),
    ("Kraft Shredded Mild Cheddar Cheese 8 oz", "Dairy", "Refrigerator"),
    ("Cooked Chicken Breast", "Meat & Seafood", "Refrigerator"),
    # an alias must be the whole name: a brand we cannot vouch for is no match
    ("Kirkland Large Eggs 24 ct", "Dairy", "Refrigerator"),
    # 2026-12-08 aliases do not reach their near neighbours
    ("Heavy Whipping Cream", "Dairy", "Refrigerator"),    # mostly ultrapasteurized (product 11): not "heavy"
    ("Heavy Whipping Cream", "Dairy", "Freezer"),         # and never a freezer time
    ("Ground Beef Jerky", "Meat & Seafood", "Pantry"),
    ("Cooked Ground Beef", "Meat & Seafood", "Refrigerator"),
    ("Cooked Quinoa", "Pasta & Grains", "Refrigerator"),  # the alias is uncooked
    ("Natural Peanut Butter", "Snacks", "Pantry"),        # FoodKeeper: natural keeps in the fridge only
    ("Tuna", "Meat & Seafood", "Refrigerator"),           # fresh fish: the canned alias needs a canned category
    ("Lemon Juice", "Produce", "Refrigerator"),
    ("Spinach Dip", "Produce", "Refrigerator"),
    ("Maple Syrup", "Condiments", "Pantry"),              # glass and plastic differ
    ("Frozen Blueberries", "Frozen", "Refrigerator"),     # fresh berries' fridge time is not for thawed ones
    ("Chicken Tenders", "Frozen", "Freezer"),             # raw tenderloins or breaded: the name does not say
    ("Frozen Bacon", "Frozen", "Freezer"),                # cured rows are not in the raw fallback
    ("Frozen Chicken Nuggets", "Frozen", "Freezer"),
])
def test_anything_unsure_gets_no_estimate(name, category, location):
    assert FK.estimate(name, category, location) is None


def test_milk_asks_for_the_printed_date():
    est = FK.estimate("Whole Milk", "Dairy", "Refrigerator")
    assert est["package"] is True and "days" not in est
    assert FK.estimated_date(est, TODAY) is None


def test_spanish_names_come_with_the_match():
    assert FK.estimate("Yogurt", "Dairy", "Fridge")["product"]["name_es"] == "Yogur"


def _item(**kw):
    base = dict(name="Ketchup", category="Condiments", location="Pantry", quantity=1)
    base.update(kw)
    return ItemDB(**base)


def test_opened_only_brings_the_date_forward():
    item = _item(expiry_date=TODAY + timedelta(days=365))           # Ketchup: 6 months in the fridge once opened
    # the time is FoodKeeper's fridge time and the ketchup is in the pantry: the app must say "keep it in the fridge"
    assert D.mark_opened(item, TODAY) == {"moved": True, "keep_in_fridge": True}
    assert item.expiry_date == TODAY + timedelta(days=180) and item.opened_on == TODAY
    assert item.date_source == "opened" and item.undo_action == "opened"
    soon = _item(expiry_date=TODAY + timedelta(days=10))
    assert D.mark_opened(soon, TODAY) == {"moved": False, "keep_in_fridge": False}
    assert soon.expiry_date == TODAY + timedelta(days=10)
    fridge = _item(location="Refrigerator", expiry_date=TODAY + timedelta(days=365))
    assert D.mark_opened(fridge, TODAY) == {"moved": True, "keep_in_fridge": False}
    with pytest.raises(D.Refused):
        D.mark_opened(soon, TODAY)                                   # already opened


def test_frozen_sets_freezer_time_and_undo_puts_everything_back():
    item = _item(name="Chicken thighs", category="Meat & Seafood", location="Refrigerator",
                 expiry_date=TODAY + timedelta(days=1), date_kind="use_by", date_source="printed")
    assert D.mark_frozen(item, TODAY) == {"moved": True}
    assert item.location == "Freezer" and item.expiry_date == TODAY + timedelta(days=270)
    assert item.date_kind == "best_before" and item.frozen_on == TODAY
    assert D.undo(item) == "frozen"
    assert item.location == "Refrigerator" and item.expiry_date == TODAY + timedelta(days=1)
    assert item.date_kind == "use_by" and item.date_source == "printed" and item.frozen_on is None
    assert item.prev_state is None


@pytest.mark.parametrize("kw,code", [
    (dict(name="Eggs", category="Dairy", location="Refrigerator", expiry_date=TODAY), "not_recommended"),
    (dict(name="Chicken thighs", category="Meat & Seafood", location="Refrigerator",
          expiry_date=TODAY - timedelta(days=1), date_kind="use_by"), "past_use_by"),
    (dict(name="Ice Cream", category="Frozen", location="Freezer", expiry_date=TODAY), "already_frozen"),
    # an estimated date with no kind that has passed is not lengthened either
    (dict(name="Chicken thighs", category="Meat & Seafood", location="Refrigerator",
          expiry_date=TODAY - timedelta(days=1), date_source="estimate"), "past_date"),
])
def test_frozen_refusals_change_nothing(kw, code):
    _refusal(kw, code)


def test_a_passed_best_before_date_may_still_be_frozen():
    item = _item(name="Bread", category="Bakery", location="Counter", expiry_date=TODAY - timedelta(days=1),
                 date_kind="best_before")
    assert D.mark_frozen(item, TODAY)["moved"] is True and item.location == "Freezer"


def _refusal(kw, code):
    item = _item(**kw)
    before = (item.location, item.expiry_date, item.prev_state)
    with pytest.raises(D.Refused) as r:
        D.mark_frozen(item, TODAY)
    assert r.value.code == code and (item.location, item.expiry_date, item.prev_state) == before


# --- routes (Core, through the test client) ---------------------------------------------------------------------
# Ported from pantrypal_premium 6d1214c tests/test_foodkeeper.py; Core has one household and no check-in yet.


def test_estimate_route(client):
    est = client.get("/items/date-estimate", params={"name": "Greek Yogurt", "category": "Dairy", "location": "Refrigerator"}).json()["estimate"]
    assert est["days"] == [7, 14] and est["source"] == "USDA FoodKeeper" and est["expiry_date"]
    assert client.get("/items/date-estimate", params={"name": "Toilet Paper", "category": "Household", "location": "Pantry"}).json() == {"estimate": None}


def test_opened_undo_and_a_hand_edit_clears_undo(client):
    iid = client.post("/items", json={"name": "Ketchup", "category": "Condiments", "location": "Pantry", "quantity": 1,
                                      "expiry_date": str(date.today() + timedelta(days=365))}).json()["id"]
    assert client.post("/items/999999/opened").status_code == 404
    r = client.post(f"/items/{iid}/opened").json()
    assert r["date_changed"] is True and r["keep_in_fridge"] is True and r["item"]["undo_action"] == "opened"
    listed = client.get("/items").json()
    assert listed[0]["undo_action"] == "opened" and listed[0]["date_source"] == "opened"     # the list carries it too
    again = client.post(f"/items/{iid}/opened")
    assert again.status_code == 409 and again.json()["detail"] == "already_opened"
    client.put(f"/items/{iid}", json={"expiry_date": str(date.today() + timedelta(days=30))})
    undo = client.post(f"/items/{iid}/undo-date")
    assert undo.status_code == 409 and undo.json()["detail"] == "nothing_to_undo"


def test_frozen_then_undo_through_the_routes(client):
    iid = client.post("/items", json={"name": "Chicken thighs", "category": "Meat & Seafood", "location": "Refrigerator",
                                      "quantity": 1, "expiry_date": str(date.today() + timedelta(days=2))}).json()["id"]
    r = client.post(f"/items/{iid}/frozen").json()
    assert r["item"]["location"] == "Freezer" and r["item"]["undo_action"] == "frozen"
    back = client.post(f"/items/{iid}/undo-date").json()["item"]
    assert back["location"] == "Refrigerator" and back["frozen_on"] is None


# Research wave 5: the rough fallback by category, labelled rough, never for meat, seafood or deli.

def test_category_estimate_is_a_rough_span_from_foodkeeper_products_in_that_category():
    got = FK.category_estimate("Dairy", "Refrigerator")
    assert got["rough"] is True and got["place"] == "fridge"
    lo, hi = got["days"]
    assert 0 < lo <= hi


def test_category_estimate_is_never_offered_for_meat_seafood_or_deli():
    assert FK.category_estimate("Meat & Seafood", "Refrigerator") is None
    assert FK.category_estimate("Deli", "Refrigerator") is None


def test_category_estimate_needs_a_known_place_and_a_known_category():
    assert FK.category_estimate("Dairy", "Garage shelf") is None
    assert FK.category_estimate("Uncategorized", "Pantry") is None
    assert FK.category_estimate(None, "Pantry") is None


def test_a_rough_guess_is_conservative_and_only_for_perishables():
    """Never two years for a carton of milk shelved in the pantry: long-life spans are not offered at all."""
    assert FK.category_estimate("Dairy", "Pantry") is None
    assert FK.category_estimate("Canned Goods", "Pantry") is None
    fridge = FK.category_estimate("Dairy", "Refrigerator")
    assert fridge["days"][0] <= 14 and fridge["days"][1] <= FK.ROUGH_MAX_DAYS


def test_oils_rough_span_is_measured_on_its_old_categories():
    # category 23 joined oils for real matches (sesame, coconut); the rough guess for an unmatched oil must not lengthen
    assert FK.category_estimate("Oils & Vinegars", "Refrigerator")["days"] == [7, 14]


def test_a_raw_row_saved_on_a_frozen_item_keeps_its_freezer_time_only():
    from app.item_dates import product_for
    from app.models import ItemDB
    berries = ItemDB(name="Blueberries", category="Frozen", location="Freezer", foodkeeper_id=254)
    p = product_for(berries)
    assert p["id"] == 254 and p["freezer"] == [240, 360] and p["fridge"] is None and p["pantry"] is None
    fresh = ItemDB(name="Blueberries", category="Produce", location="Refrigerator", foodkeeper_id=254)
    assert product_for(fresh)["fridge"] == [7, 14]
    assert FK.by_id(254)["fridge"] == [7, 14]              # the shared row itself is never changed
