"""The check-in: which items it asks about, and what each answer does.

Ported from pantrypal_premium 6d1214c tests/test_checkin.py, for one household (no pantry cases, no per-person counts).
"""
from datetime import date, datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app import checkin as C
from app.models import Base, ItemDB, ItemOutcomeDB

TODAY = date.today()
# The week is UTC, like the outcome rows' created_at: a local date put them in different weeks on US Sunday
# evenings (2026-11-29, two tests failed locally; CI and the app run in UTC, so only non-UTC machines saw it).
WEEK = datetime.utcnow().date()


@pytest.fixture()
def db():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    yield session
    session.close()


def _add(db, name, days, qty=1):
    i = ItemDB(name=name, quantity=qty, expiry_date=None if days is None else TODAY + timedelta(days=days))
    db.add(i)
    db.commit()
    return i


def test_it_asks_about_past_dates_only_oldest_first(db):
    _add(db, "Yogurt", -1)
    _add(db, "Spinach", -2)
    _add(db, "Avocados", 0)            # best by today: not past yet
    _add(db, "Rice", 300)
    _add(db, "No date", None)
    assert [i.name for i in C.due(db, TODAY)] == ["Spinach", "Yogurt"]


def test_used_tossed_and_some_take_the_item_out_and_are_logged(db):
    for outcome in ("used", "tossed", "some"):
        item = _add(db, f"Milk {outcome}", -1, qty=2)
        C.record(db, item, outcome, user_id="u4")
    assert C.due(db, TODAY) == []
    assert db.query(ItemDB).count() == 0
    rows = db.query(ItemOutcomeDB).order_by(ItemOutcomeDB.id).all()
    assert [(r.name, r.quantity, r.outcome, r.user_id) for r in rows] == [
        ("Milk used", 2, "used", "u4"), ("Milk tossed", 2, "tossed", "u4"), ("Milk some", 2, "some", "u4")]


def test_still_good_keeps_the_item_and_can_move_its_date(db):
    item = _add(db, "Cheddar", -1)
    C.record(db, item, "kept", user_id=None, new_expiry=TODAY + timedelta(days=10))
    assert db.query(ItemDB).one().expiry_date == TODAY + timedelta(days=10)
    assert C.due(db, TODAY) == []


def test_kept_without_a_new_date_or_skipped_rests_for_a_week_then_comes_back(db):
    kept, skipped = _add(db, "Cheddar", -1), _add(db, "Bread", -1)
    C.record(db, kept, "kept", user_id=None)
    C.record(db, skipped, "skipped", user_id=None)
    assert C.due(db, TODAY) == []
    for r in db.query(ItemOutcomeDB):
        r.created_at = datetime.combine(TODAY, datetime.min.time()) - timedelta(days=C.REST_DAYS + 1)  # TODAY, not utcnow: they differ after 00:00 UTC
    db.commit()
    assert sorted(i.name for i in C.due(db, TODAY)) == ["Bread", "Cheddar"]



def test_the_routes_take_the_gateways_string_user_id(client):
    """The gateway sends users.id, a string: the body must accept it (an int field 422'd every answer once)."""
    iid = client.post("/items", json={"name": "Yogurt", "quantity": 1, "expiry_date": str(TODAY - timedelta(days=2))}).json()["id"]
    got = client.get("/checkin").json()
    assert [i["name"] for i in got["items"]] == ["Yogurt"] and got["items"][0]["days_past"] == 2
    assert client.post(f"/checkin/{iid}", json={"outcome": "used", "user_id": "a1b2-uuid"}).json()["outcome"] == "used"
    assert client.post("/checkin/999999", json={"outcome": "used"}).status_code == 404
    other = client.post("/items", json={"name": "Milk", "quantity": 1, "expiry_date": str(TODAY - timedelta(days=1))}).json()["id"]
    assert client.post(f"/checkin/{other}", json={"outcome": "eaten"}).status_code == 400


def test_checkin_never_keeps_a_use_by_item(client):
    iid = client.post("/items", json={"name": "Chicken thighs", "quantity": 1, "date_kind": "use_by",
                                      "expiry_date": str(TODAY - timedelta(days=1))}).json()["id"]
    r = client.post(f"/checkin/{iid}", json={"outcome": "kept"})
    assert r.status_code == 409 and r.json()["detail"] == "use_by"
    assert client.post(f"/checkin/{iid}", json={"outcome": "tossed"}).json()["outcome"] == "tossed"


def test_cooking_needs_at_least_one(client):
    iid = client.post("/items", json={"name": "Rice", "quantity": 2}).json()["id"]
    assert client.post(f"/checkin/cooked/{iid}", json={"quantity": 0}).status_code == 422
    assert client.post(f"/checkin/cooked/{iid}", json={"quantity": 1}).json()["left"] == 1


def test_checkin_empty_pantry(client):
    assert client.get("/checkin").json() == {"count": 0, "items": []}
    w = client.get("/checkin/week").json()
    assert (w["used"], w["lost"], w["base"]) == (0, 0, 0)


# ── research wave 2 (roadmap 5e): cooking counts as used, and the week ─────────────────────────────────────────────

def test_cooking_takes_what_it_used_and_logs_it_as_cooked(db):
    beans = _add(db, "Kidney beans", 30, qty=3)
    chicken = _add(db, "Chicken thighs", 2, qty=1)
    C.use_in_cooking(db, beans, 1, user_id="u4")
    C.use_in_cooking(db, chicken, 5, user_id="u4")          # asked for more than there is: uses what there is
    assert db.query(ItemDB).one().quantity == 2                # beans stay, chicken is gone
    rows = db.query(ItemOutcomeDB).order_by(ItemOutcomeDB.id).all()
    assert [(r.name, r.quantity, r.outcome) for r in rows] == [("Kidney beans", 1, "cooked"), ("Chicken thighs", 1, "cooked")]


def test_an_item_cooked_with_this_week_is_not_asked_about(db):
    old = _add(db, "Old rice", -3, qty=4)
    C.use_in_cooking(db, old, 1, user_id=None)
    assert C.due(db, TODAY) == []


def test_the_week_puts_wins_first_and_counts_some_in_both(db):
    for outcome in ("used", "used", "some", "tossed", "kept", "skipped"):
        C.record(db, _add(db, f"x {outcome}", -1), outcome, user_id=None)
    C.use_in_cooking(db, _add(db, "beans", 9, qty=2), 1, user_id=None)
    w = C.week(db, C.week_start(WEEK))
    assert (w["used"], w["used_checkin"], w["cooked"], w["lost"], w["base"]) == (4, 3, 1, 2, 5)


def test_last_weeks_answers_are_not_this_weeks(db):
    C.record(db, _add(db, "milk", -1), "used", user_id=None)
    row = db.query(ItemOutcomeDB).one()
    row.created_at = datetime.combine(C.week_start(WEEK) - timedelta(days=1), datetime.min.time())
    db.commit()
    assert C.week(db, C.week_start(WEEK))["base"] == 0
    assert C.week(db, C.week_start(WEEK) - timedelta(days=7))["used"] == 1


def test_checkin_week_has_no_people_field(db):
    """Core keeps household totals only: who used what is never counted."""
    C.record(db, _add(db, "a", -1), "used", user_id="u1")
    C.record(db, _add(db, "c", -1), "tossed", user_id="u2")
    w = C.week(db, C.week_start(WEEK))
    assert "by_person" not in w and "people" not in w
