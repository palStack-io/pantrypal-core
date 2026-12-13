"""Keep it longer tips. Ported from pantrypal_premium 6d1214c tests/test_tips.py, for one household."""
import asyncio
from datetime import date, timedelta

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import foodkeeper as FK
from app import item_dates as D
from app import tips as TP
from app.models import Base, ItemDB
from app.routes import tips as R

TODAY = date.today()


# ── the data ─────────────────────────────────────────────────────────────────

def test_every_tip_names_the_page_and_the_sentence_it_rests_on():
    tips = TP.all_tips()
    assert len(tips) >= 30
    assert len({t["id"] for t in tips}) == len(tips)
    for t in tips:
        src = t["source"]
        assert src["url"].startswith("https://"), t["id"]
        assert len(src["quote"]) >= 15, t["id"]
        assert src["name"] and src["checked"], t["id"]
        assert t["place"] in TP.PLACES and t["kind"] in TP.KINDS, t["id"]
        for part in ("title", "body"):
            assert t[part]["en"].strip() and t[part]["es"].strip(), t["id"]


def test_foodkeeper_ids_in_tips_are_real_products():
    for t in TP.all_tips():
        for pid in t.get("fk", []):
            assert FK.by_id(pid) is not None, (t["id"], pid)


def test_clients_never_get_the_quote():
    assert "quote" not in TP.public(TP.all_tips()[0])["source"]


def test_no_emoji_or_exclamation_in_tip_copy():
    for t in TP.all_tips():
        for part in ("title", "body"):
            for lang in ("en", "es"):
                text = t[part][lang]
                assert "!" not in text and all(ord(c) < 0x2190 or c in "−…°" for c in text), (t["id"], text)


# ── which tips an item gets ──────────────────────────────────────────────────

def ids(name, category=None):
    return [t["id"] for t in TP.for_item(name, FK.match(name, category))]


@pytest.mark.parametrize("name,category,tip", [
    ("Bananas", "Produce", "bananas-fridge"),
    ("Sourdough bread", "Bakery", "bread-no-fridge"),
    ("Basil", "Produce", "basil-water"),
    ("Fresh parsley", "Produce", "herbs-fridge"),
    ("Eggs", "Dairy", "eggs-shelf"),
    ("Cherry tomatoes", "Produce", "tomatoes"),
    ("Sweet potatoes", "Produce", "airy-pantry"),
    ("Blueberries", "Produce", "fridge-produce"),
    ("Garlic", "Produce", "garlic"),
    ("Butter", "Dairy", "butter-out"),
])
def test_a_food_gets_its_tip(name, category, tip):
    assert tip in ids(name, category)


@pytest.mark.parametrize("name,category,tip", [
    ("Bread crumbs", "Bakery", "bread-no-fridge"),
    ("Peanut butter", "Condiments", "butter-out"),
    ("Sweet potatoes", "Produce", "potatoes"),
    ("Garlic powder", "Spices", "garlic"),
    ("Basil", "Produce", "herbs-fridge"),
    ("Cherry tomatoes", "Produce", "fridge-produce"),
    ("Dried basil", "Spices", "basil-water"),
    ("Orange juice", "Beverages", "counter-fruit"),
    ("Green onions", "Produce", "airy-pantry"),
])
def test_a_lookalike_does_not(name, category, tip):
    assert tip not in ids(name, category)


def test_at_most_three_and_general_tips_never_attach_to_an_item():
    assert len(ids("Eggs", "Dairy")) <= TP.MAX_PER_ITEM
    general = {t["id"] for t in TP.all_tips() if not t["foods"] and not t["fk"]}
    assert not general & set(ids("Leftover soup")) and not general & set(ids("Milk", "Dairy"))


def test_an_unknown_food_gets_nothing():
    assert ids("Mystery jar") == []


# ── the freezer line equals the button ───────────────────────────────────────

def _item(name, category, location, expiry, kind=None):
    return ItemDB(id=1, name=name, category=category, location=location, expiry_date=expiry,
                  date_kind=kind, quantity=1)


@pytest.mark.parametrize("name,category", [("Shredded cheese", "Dairy"), ("Bananas", "Produce"), ("Bread", "Bakery")])
def test_keeps_about_is_the_date_a_tap_sets(name, category):
    item = _item(name, category, "Fridge", TODAY + timedelta(days=2))
    line = TP.freeze_line(item.location, item.expiry_date, item.date_kind, D.product_for(item), TODAY)
    assert line and "days" in line
    D.mark_frozen(item, TODAY)
    assert item.expiry_date == TODAY + timedelta(days=line["days"])


def test_not_recommended_says_so_and_the_button_refuses():
    item = _item("Avocados", "Produce", "Counter", TODAY + timedelta(days=2))
    p = D.product_for(item)
    assert TP.freeze_line(item.location, item.expiry_date, item.date_kind, p, TODAY) == {"no": True}
    assert TP.quick(item.name, item.location, item.expiry_date, item.date_kind, p, TODAY) == {"kind": "no_freeze"}
    with pytest.raises(D.Refused):
        D.mark_frozen(item, TODAY)


def test_no_line_when_the_button_would_refuse_or_it_is_already_frozen():
    passed = _item("Shredded cheese", "Dairy", "Fridge", TODAY - timedelta(days=1))
    assert TP.freeze_line(passed.location, passed.expiry_date, None, D.product_for(passed), TODAY) is None
    with pytest.raises(D.Refused):
        D.mark_frozen(passed, TODAY)
    frozen = _item("Shredded cheese", "Dairy", "Freezer", TODAY + timedelta(days=30))
    assert TP.freeze_line(frozen.location, frozen.expiry_date, None, D.product_for(frozen), TODAY) is None


def test_a_passed_best_before_date_can_still_be_frozen_like_the_button():
    item = _item("Shredded cheese", "Dairy", "Fridge", TODAY - timedelta(days=1), "best_before")
    assert "days" in TP.freeze_line(item.location, item.expiry_date, item.date_kind, D.product_for(item), TODAY)


def test_quick_falls_back_to_the_first_tip():
    q = TP.quick("Basil", "Counter", TODAY + timedelta(days=2), None, FK.match("Basil", "Produce"), TODAY)
    assert q["kind"] in ("tip", "freeze")


# ── the routes (Core has one household) ─────────────────────────────────────────────

@pytest.fixture()
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    s.add_all([
        ItemDB(id=1, name="Shredded cheese", category="Dairy", location="Fridge", quantity=1,
               expiry_date=TODAY + timedelta(days=2)),
        ItemDB(id=2, name="Bananas", category="Produce", location="Counter", quantity=1,
               expiry_date=TODAY + timedelta(days=1)),
        ItemDB(id=3, name="Peas", category="Frozen", location="Freezer", quantity=1,
               expiry_date=TODAY),
        ItemDB(id=5, name="Mystery jar", category="Condiments", location="Pantry", quantity=1,
               expiry_date=TODAY),
    ])
    s.commit()
    yield s
    s.close()


def run(coro):
    return asyncio.run(coro)


def test_item_card_and_404_for_an_unknown_item(db):
    card = run(R.item_tips(1, db))
    assert card["storage"]["freezer"] and card["freeze"]["days"] > 0 and card["source"] == "USDA FoodKeeper"
    with pytest.raises(HTTPException) as e:
        run(R.item_tips(4, db))
    assert e.value.status_code == 404


def test_quick_leaves_out_unknown_items_and_bad_ids(db):
    out = run(R.quick_tips("1,2,4,5", db))["items"]
    assert set(out) == {"1", "2"}
    with pytest.raises(HTTPException):
        run(R.quick_tips("1,x", db))


def test_mine_is_soonest_first_and_skips_the_freezer(db):
    out = run(R.my_tips(3, db))["items"]
    assert [i["item_id"] for i in out] == [2, 1]


def test_every_tip_lists():
    assert len(run(R.list_tips())["tips"]) == len(TP.all_tips())
