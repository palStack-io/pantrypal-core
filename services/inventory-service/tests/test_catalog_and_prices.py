"""The product catalog and what was paid.

Ported from pantrypal_premium 6d1214c tests/test_catalog.py and tests/test_prices.py, through Core's test client and
without the pantry cases (Core has one household).
"""
from datetime import date

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import catalog as C
from app import prices as P
from app.models import Base

TODAY = date(2026, 10, 23)


@pytest.fixture()
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    yield s
    s.close()


# ── the catalog ──

def test_creating_an_item_with_a_barcode_remembers_it(client, session_factory):
    client.post("/items", json={"barcode": "0818290014856", "name": "Chobani Greek Yogurt Plain", "brand": "Chobani",
                                "category": "Dairy"})
    s = session_factory()
    assert C.lookup(s, "0818290014856") == {"barcode": "0818290014856", "name": "Chobani Greek Yogurt Plain",
                                           "brand": "Chobani", "category": "Dairy", "foodkeeper_id": None}


def test_a_kept_estimate_stores_its_foodkeeper_product_and_a_later_plain_add_keeps_it(client, session_factory):
    client.post("/items", json={"barcode": "123", "name": "Yogurt", "category": "Dairy", "location": "Refrigerator",
                                "date_source": "estimate", "foodkeeper_id": 33})
    assert client.post("/items/bulk", json={"items": [{"barcode": "123", "name": "Yogurt", "category": "Dairy"}]}).status_code == 201
    assert C.lookup(session_factory(), "123")["foodkeeper_id"] == 33


def test_no_barcode_stores_nothing_and_an_unknown_barcode_is_none(client, session_factory):
    client.post("/items", json={"name": "Apples", "category": "Produce"})
    s = session_factory()
    assert C.lookup(s, "999") is None and C.lookup(s, "") is None


def test_a_client_cannot_teach_the_catalog_a_match_the_server_does_not_make(client, session_factory):
    client.post("/items", json={"barcode": "777", "name": "Chicken breast", "category": "Meat & Seafood",
                                "location": "Refrigerator", "date_source": "estimate", "foodkeeper_id": 1})
    assert C.lookup(session_factory(), "777")["foodkeeper_id"] is None


# ── prices ──

def test_name_key_folds_case_spaces_and_plurals():
    assert P.name_key("Organic  Bananas ") == P.name_key("organic banana") == "organic banana"


def test_unit_price_from_a_line_total():
    assert P.unit_price(398, 2) == 199 and P.unit_price(1899, None) == 1899
    assert P.unit_price(None, 2) is None and P.unit_price(0, 1) is None


def test_record_skips_rows_without_a_usable_price(db):
    made = P.record(db, [
        {"name": "Spinach", "line_total_cents": 398, "quantity": 2, "store": "Costco", "source": "receipt"},
        {"name": "Bananas"},                                   # no price: skipped, never guessed
        {"name": "  ", "unit_price_cents": 100},               # no name: skipped
    ], "u1", TODAY)
    assert len(made) == 1 and made[0].unit_price_cents == 199 and made[0].bought_on == TODAY


def test_last_price_prefers_the_item_then_barcode_then_name(db):
    P.record(db, [{"name": "Whole Milk", "barcode": "111", "unit_price_cents": 389, "bought_on": date(2026, 10, 1)}], None, TODAY)
    P.record(db, [{"name": "whole milks", "unit_price_cents": 429, "bought_on": date(2026, 10, 20)}], None, TODAY)
    assert P.last_price(db, barcode="111").unit_price_cents == 389
    assert P.last_price(db, name="Whole Milk").unit_price_cents == 429      # newest by name
    assert P.last_price(db, name="Oat milk") is None


def test_price_routes_record_and_read_back(client):
    iid = client.post("/items", json={"name": "Whole Milk", "category": "Dairy"}).json()["id"]
    assert client.post("/prices", json={"prices": [{"item_id": iid, "name": "Whole Milk", "unit_price_cents": 349}]}).json() == {"recorded": 1}
    got = client.get("/prices/last", params={"item_id": iid}).json()["price"]
    assert got["unit_price_cents"] == 349 and got["source"] == "typed"
    assert client.get("/prices/last", params={"name": "Saffron"}).json() == {"price": None}
    assert client.post("/prices", json={"prices": [{"item_id": 999999, "name": "x", "unit_price_cents": 1}]}).status_code == 404
