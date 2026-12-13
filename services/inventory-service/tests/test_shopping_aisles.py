"""Store aisles for the shopping list (2026-12-08): every item lands in an aisle, stores keep their own order, and a
household's choice is remembered for the next time the same item goes on the list."""
import asyncio
import json

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import aisles as A
from app.models import Base, ShoppingListDB
from app.routes import shopping as S
from app.routes import shopping_stores as ST
from app.schemas import ShoppingListCreate, ShoppingListUpdate


@pytest.fixture()
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    yield s
    s.close()



def run(coro):
    return asyncio.run(coro)


# ── the aisle table ──────────────────────────────────────────────────────────

@pytest.mark.parametrize("name,aisle", [
    ("Whole milk", "dairy"), ("Baby spinach", "produce"), ("Sourdough loaf", "bakery"), ("Chicken breast", "meat"),
    ("Frozen peas", "frozen"), ("Peas", "produce"), ("Chickpeas", "pantry"), ("Canned tomatoes", "pantry"),
    ("Cheddar", "dairy"), ("Basmati rice", "pantry"), ("Cumin", "baking"), ("Coffee beans", "breakfast"),
    ("Paper towels", "household"), ("Shampoo", "personal"), ("Dog food", "pet"), ("Something odd", "other"),
])
def test_every_item_lands_in_an_aisle(name, aisle):
    assert A.guess_aisle(name) == aisle


def test_a_real_category_is_used_when_the_name_says_nothing():
    assert A.guess_aisle("Mystery jar", "Condiments") == "pantry"
    assert A.guess_aisle("Thing", "Uncategorized") == "other"


def test_every_category_belongs_to_exactly_one_aisle():
    from app.categorize import CATEGORIES_SEED
    cats = [c for a in A._data()["aisles"] for c in a["categories"]]
    assert sorted(cats) == sorted(c["name"] for c in CATEGORIES_SEED)
    assert len(cats) == len(set(cats))


def test_a_store_order_keeps_every_aisle_once():
    order = A.store_order(json.dumps(["frozen", "nope", "produce", "frozen"]))
    assert order[:2] == ["frozen", "produce"]
    assert sorted(order) == sorted(A.aisle_keys())
    assert A.store_order(None) == A.aisle_keys()
    assert A.store_order("not json") == A.aisle_keys()


# ── stores ───────────────────────────────────────────────────────────────────

def test_stores_have_their_own_order(db):
    tj = run(ST.create_store(ST.StoreCreate(name="  Trader  Joe's "), db))
    assert tj["name"] == "Trader Joe's" and tj["aisle_order"] == A.aisle_keys()
    run(ST.update_store(tj["id"], ST.StoreUpdate(aisle_order=["frozen", "produce"]), db))
    out = run(ST.list_stores(db))
    assert out["stores"][0]["aisle_order"][:2] == ["frozen", "produce"] and out["aisles"] == A.aisle_keys()
    with pytest.raises(HTTPException) as e:
        run(ST.update_store(tj["id"] + 99, ST.StoreUpdate(name="Nowhere"), db))
    assert e.value.status_code == 404


def test_store_names_are_required_and_unique(db):
    run(ST.create_store(ST.StoreCreate(name="Costco"), db))
    with pytest.raises(HTTPException) as e:
        run(ST.create_store(ST.StoreCreate(name="costco"), db))
    assert e.value.status_code == 409
    with pytest.raises(HTTPException) as e:
        run(ST.create_store(ST.StoreCreate(name="   "), db))
    assert e.value.status_code == 422


def test_deleting_a_store_sends_its_items_back_to_any_store(db):
    c = run(ST.create_store(ST.StoreCreate(name="Costco"), db))
    item = run(S.create_shopping_list_item(ShoppingListCreate(name="Olive oil", store_id=c["id"]), db))
    assert item.store_id == c["id"]
    run(ST.delete_store(c["id"], db))
    assert db.get(ShoppingListDB, item.id).store_id is None


# ── items ────────────────────────────────────────────────────────────────────

def test_a_new_item_shows_its_guessed_aisle(db):
    item = run(S.create_shopping_list_item(ShoppingListCreate(name="Whole milk"), db))
    assert item.aisle == "dairy" and item.aisle_set is False and item.store_id is None


def test_a_moved_item_is_remembered_next_time(db):
    c = run(ST.create_store(ST.StoreCreate(name="Costco"), db))
    first = run(S.create_shopping_list_item(ShoppingListCreate(name="Lemons"), db))
    run(S.update_shopping_list_item(first.id, ShoppingListUpdate(store_id=c["id"], aisle="pantry"), db))
    run(S.delete_shopping_list_item(first.id, db))
    again = run(S.create_shopping_list_item(ShoppingListCreate(name="lemon"), db))
    assert again.store_id == c["id"] and again.aisle == "pantry" and again.aisle_set is True
    other = run(S.create_shopping_list_item(ShoppingListCreate(name="Oranges"), db))
    assert other.aisle == "produce" and other.store_id is None   # another item keeps its own guess


def test_adding_from_a_store_screen_does_not_pin_the_item_there(db):
    c = run(ST.create_store(ST.StoreCreate(name="Costco"), db))
    run(S.create_shopping_list_item(ShoppingListCreate(name="Paper towels", store_id=c["id"]), db))
    later = run(S.create_shopping_list_item(ShoppingListCreate(name="Paper towels"), db))
    assert later.store_id is None


def test_choosing_let_it_guess_clears_the_aisle(db):
    item = run(S.create_shopping_list_item(ShoppingListCreate(name="Milk", aisle="frozen"), db))
    assert item.aisle == "frozen" and item.aisle_set
    back = run(S.update_shopping_list_item(item.id, ShoppingListUpdate(aisle=None), db))
    assert back.aisle == "dairy" and not back.aisle_set


def test_unknown_aisles_and_stores_are_refused(db):
    with pytest.raises(HTTPException) as e:
        run(S.create_shopping_list_item(ShoppingListCreate(name="Milk", aisle="aisle 9"), db))
    assert e.value.status_code == 422
    with pytest.raises(HTTPException) as e:
        run(S.create_shopping_list_item(ShoppingListCreate(name="Milk", store_id=999), db))
    assert e.value.status_code == 422


def test_a_remembered_store_that_was_deleted_is_not_used(db):
    c = run(ST.create_store(ST.StoreCreate(name="Costco"), db))
    i = run(S.create_shopping_list_item(ShoppingListCreate(name="Rice"), db))
    run(S.update_shopping_list_item(i.id, ShoppingListUpdate(store_id=c["id"]), db))
    run(ST.delete_store(c["id"], db))
    again = run(S.create_shopping_list_item(ShoppingListCreate(name="Rice"), db))
    assert again.store_id is None
