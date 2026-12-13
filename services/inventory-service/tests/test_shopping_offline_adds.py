"""Offline adds (2026-12-08): the web list queues changes while the signal is gone and sends them when it is back. An
add whose answer was lost is sent again with the same client_id; the server must return the first row, never a second."""
import asyncio
from unittest.mock import patch

import pytest
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.models import Base, ShoppingListDB
from app.routes import shopping as S
from app.schemas import ShoppingListCreate


@pytest.fixture()
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    yield s
    s.close()



def add(db, **kw):
    return asyncio.run(S.create_shopping_list_item(ShoppingListCreate(**kw), db))


def test_same_client_id_twice_makes_one_row(db):
    a = add(db, name="Milk", client_id="c-1")
    b = add(db, name="Milk", client_id="c-1")
    assert a.id == b.id and b.client_id == "c-1"
    assert db.query(ShoppingListDB).count() == 1


def test_different_client_ids_make_two_rows(db):
    a = add(db, name="Milk", client_id="c-1")
    b = add(db, name="Milk", client_id="c-2")
    assert a.id != b.id
    assert db.query(ShoppingListDB).count() == 2


def test_a_blank_client_id_is_no_client_id(db):
    add(db, name="Milk", client_id="")
    add(db, name="Milk", client_id="  ")
    assert db.query(ShoppingListDB).count() == 2


def test_adds_without_client_id_are_never_merged(db):
    add(db, name="Milk")
    add(db, name="Milk")
    assert db.query(ShoppingListDB).count() == 2


def test_two_copies_racing_return_the_winner(db):
    first = add(db, name="Milk", client_id="c-9")
    # The second copy misses the lookup (as if both arrived together) and hits the unique index instead.
    with patch.object(S, "_by_client_id", side_effect=[None, db.query(ShoppingListDB).get(first.id)]):
        again = add(db, name="Milk", client_id="c-9")
    assert again.id == first.id
    assert db.query(ShoppingListDB).count() == 1


def test_the_unique_index_exists(db):
    db.add(ShoppingListDB(name="A", client_id="x"))
    db.commit()
    db.add(ShoppingListDB(name="B", client_id="x"))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()


def test_list_order_is_stable_for_the_same_moment(db):
    from datetime import datetime
    t = datetime(2026, 12, 8, 12, 0, 0)
    for n in ("A", "B", "C"):
        db.add(ShoppingListDB(name=n, added_date=t))
    db.commit()
    names = [i.name for i in asyncio.run(S.get_shopping_list(True, db))]
    assert names == ["C", "B", "A"]


def test_rows_without_client_id_survive_the_index(db):
    """An existing database: old rows have no client_id, and NULLs never clash in the unique index."""
    for n in ("A", "B", "C"):
        db.add(ShoppingListDB(name=n))
    db.commit()
    assert db.query(ShoppingListDB).filter(ShoppingListDB.client_id.is_(None)).count() == 3
