"""One ladder per line: the best price and date we can say "about", each with its source.

Ported from pantrypal_premium 6d1214c tests/test_estimates.py, without the shared pool and the US-average (BLS) price
cases: Core has neither, and its estimates never call out of the server.
"""
import ast
import pathlib
from datetime import date, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import catalog as C
from app import estimates as E
from app import prices as P
from app.models import Base
from app.routes import items as R

TODAY = date(2026, 10, 23)


@pytest.fixture()
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    yield s
    s.close()


def line(**kw):
    return {"name": "Large eggs", "category": "Dairy", "location": "Refrigerator", **kw}


def est(db, ln):
    return E.estimate_line(db, ln, TODAY)


def test_estimates_never_read_a_pool_or_bls():
    """Core has no shared pool and no US-average lookup: the module imports neither and calls nothing outside."""
    tree = ast.parse(pathlib.Path(E.__file__).read_text())
    names = {a.name for n in ast.walk(tree) if isinstance(n, (ast.Import, ast.ImportFrom)) for a in n.names}
    mods = {n.module for n in ast.walk(tree) if isinstance(n, ast.ImportFrom) and n.module}
    assert not ({"bls", "pool", "httpx", "requests"} & (names | mods))


# ── prices ──

def test_a_receipt_price_beats_your_last_price(db):
    P.record(db, [{"name": "Large eggs", "unit_price_cents": 399, "source": "typed"}], None, TODAY)
    got = est(db, line(receipt_price_cents=598, receipt_quantity=2))["price"]
    assert got == {"cents": 299, "unit": None, "source": "receipt", "as_of": TODAY.isoformat()}


def test_your_last_price_when_there_is_one(db):
    P.record(db, [{"name": "Large eggs", "unit_price_cents": 399, "source": "typed"}], None, TODAY)
    assert est(db, line())["price"] == {"cents": 399, "unit": None, "source": "yours", "as_of": TODAY.isoformat()}


def test_no_source_means_no_price(db):
    assert est(db, line(name="Saffron", category="Spices", location="Pantry"))["price"] is None


# ── dates ──

def test_foodkeeper_beats_a_lines_own_shelf_life(db):
    got = est(db, line(name="Yogurt", shelf_life_days=60))["date"]
    assert got["source"] == "foodkeeper" and got["rough"] is False
    assert got["expiry_date"] == (TODAY + timedelta(days=7)).isoformat() and got["foodkeeper_id"] == 33


def test_a_lines_shelf_life_when_foodkeeper_has_nothing(db):
    got = est(db, line(name="Zorbo snack bar", category="Snacks", location="Pantry", shelf_life_days=30))["date"]
    assert got == {"expiry_date": (TODAY + timedelta(days=30)).isoformat(), "source": "receipt", "rough": False,
                   "foodkeeper_id": None}


def test_the_rough_category_date_only_when_nothing_else_and_never_for_use_by(db):
    got = est(db, line(name="Zorbo drink", category="Dairy", location="Refrigerator"))["date"]
    assert got["source"] == "category" and got["rough"] is True
    assert est(db, line(name="Zorbo drink", category="Dairy", location="Refrigerator", date_kind="use_by"))["date"] is None


def test_a_package_date_product_asks_rather_than_guesses(db):
    assert est(db, line(name="Whole milk", shelf_life_days=7))["date"] == {"expiry_date": None, "source": "package",
                                                                         "rough": False, "foodkeeper_id": 27}


def test_a_catalog_match_dates_a_branded_barcode_name_foodkeeper_cannot_read(db):
    C.remember(db, "555", "Siggis Skyr Vanilla", None, "Dairy", foodkeeper_id=33)
    db.commit()
    got = est(db, line(name="Siggis Skyr Vanilla", barcode="555"))["date"]
    assert got["source"] == "foodkeeper" and got["foodkeeper_id"] == 33


def test_nothing_known_means_no_date(db):
    assert est(db, line(name="Zorbo", category="Meat & Seafood", location="Refrigerator"))["date"] is None


# ── the route ──

def test_the_route_keeps_order_and_caps_the_batch(client):
    out = client.post("/items/estimates", json={"lines": [line(), line(name="Saffron", category="Spices")]}).json()
    assert len(out["lines"]) == 2
    assert out["lines"][0]["category"] == "Dairy" and out["lines"][1]["category"] == "Spices"   # in the order sent
    assert client.post("/items/estimates", json={"lines": [line()] * 101}).status_code == 422


def test_a_typed_line_with_no_place_or_category_still_gets_a_date_and_says_where(client):
    ln = client.post("/items/estimates", json={"lines": [{"name": "Greek yogurt"}]}).json()["lines"][0]
    assert ln["category"] == "Dairy" and ln["location"] == "Refrigerator"
    assert ln["date"] and ln["date"]["source"] == "foodkeeper"
