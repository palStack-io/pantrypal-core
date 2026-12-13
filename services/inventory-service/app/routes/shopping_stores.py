"""Stores and aisles for the shopping list ("pick the store, walk its aisles"; ported from pantrypal_premium 6d1214c).

- GET    /shopping-stores            the household's stores (each with its full aisle order) and the default aisle order
- POST   /shopping-stores            {name}
- PATCH  /shopping-stores/{id}       {name?, aisle_order?}
- DELETE /shopping-stores/{id}       its items and memories go back to "any store"

Helpers used by routes/shopping.py: `present` (an item with the aisle to show), `apply_choice` (store and aisle on
create and update, remembered per item name for next time).
"""
import json
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app import aisles as A
from app.db import get_db
from app.models import ShopItemMemoryDB, ShoppingListDB, ShopStoreDB
from app.prices import name_key
from app.schemas import ShoppingListResponse

router = APIRouter(prefix="/shopping-stores")

MAX_STORES = 20
MAX_NAME = 60


# ── helpers for the shopping list ────────────────────────────────────────────

def present(item: ShoppingListDB) -> ShoppingListResponse:
    out = ShoppingListResponse.model_validate(item)
    chosen = item.aisle if A.is_aisle(item.aisle) else None
    return out.model_copy(update={"aisle": chosen or A.guess_aisle(item.name, item.category), "aisle_set": bool(chosen)})


def _store(db: Session, store_id: int) -> ShopStoreDB:
    s = db.query(ShopStoreDB).filter(ShopStoreDB.id == store_id).first()
    if not s:
        raise HTTPException(status_code=422, detail={"code": "unknown_store", "message": "That store is not one of yours."})
    return s


def _memory(db: Session, name: str) -> Optional[ShopItemMemoryDB]:
    key = name_key(name)
    if not key:
        return None
    return db.query(ShopItemMemoryDB).filter(ShopItemMemoryDB.name_key == key).first()


def remember(db: Session, name: str, store_id: Optional[int], aisle: Optional[str]) -> None:
    key = name_key(name)
    if not key:
        return
    row = _memory(db, name)
    if row is None:
        row = ShopItemMemoryDB(name_key=key)
        db.add(row)
    row.store_id = store_id
    row.aisle = aisle if A.is_aisle(aisle) else None
    row.updated_date = datetime.utcnow()


def apply_choice(db: Session, item: ShoppingListDB, sent: set, store_id: Optional[int],
                 aisle: Optional[str], new: bool) -> None:
    """Set an item's store and aisle. `sent` names the fields the client sent (null counts: "any store", "let it
    guess"). A new item fills what was not sent from what the household chose for the same name before. A person's
    choice is remembered: any store or aisle change on an existing item, and an aisle picked while adding. The store
    a new item is added under is only the screen it was added from, so that alone is not remembered."""
    if "aisle" in sent and aisle is not None and not A.is_aisle(aisle):
        raise HTTPException(status_code=422, detail={"code": "unknown_aisle", "message": "That aisle does not exist."})
    if "store_id" in sent and store_id is not None:
        _store(db, store_id)
    if new:
        mem = _memory(db, item.name)
        if mem is not None:
            if "aisle" not in sent and A.is_aisle(mem.aisle):
                item.aisle = mem.aisle
            if "store_id" not in sent and mem.store_id is not None:
                still = db.query(ShopStoreDB.id).filter(ShopStoreDB.id == mem.store_id).first()
                item.store_id = mem.store_id if still else None
    if "store_id" in sent:
        item.store_id = store_id
    if "aisle" in sent:
        item.aisle = aisle
    if (not new and sent & {"store_id", "aisle"}) or (new and "aisle" in sent and aisle is not None):
        remember(db, item.name, item.store_id, item.aisle)


# ── store routes ─────────────────────────────────────────────────────────────

class StoreCreate(BaseModel):
    name: str


class StoreUpdate(BaseModel):
    name: Optional[str] = None
    aisle_order: Optional[List[str]] = None


def _out(s: ShopStoreDB) -> dict:
    return {"id": s.id, "name": s.name, "aisle_order": A.store_order(s.aisle_order)}


def _clean_name(raw: Optional[str]) -> str:
    name = " ".join((raw or "").split())
    if not name:
        raise HTTPException(status_code=422, detail={"code": "name_required", "message": "Give the store a name."})
    return name[:MAX_NAME]


def _taken(db: Session, name: str, but: Optional[int] = None) -> bool:
    q = db.query(ShopStoreDB).filter(func.lower(ShopStoreDB.name) == name.lower())
    if but is not None:
        q = q.filter(ShopStoreDB.id != but)
    return q.first() is not None


@router.get("")
async def list_stores(db: Session = Depends(get_db)):
    rows = db.query(ShopStoreDB).order_by(ShopStoreDB.position, ShopStoreDB.id).all()
    return {"stores": [_out(s) for s in rows], "aisles": A.aisle_keys()}


@router.post("")
async def create_store(body: StoreCreate, db: Session = Depends(get_db)):
    name = _clean_name(body.name)
    count = db.query(func.count(ShopStoreDB.id)).scalar() or 0
    if count >= MAX_STORES:
        raise HTTPException(status_code=409, detail={"code": "too_many_stores", "message": f"You can keep up to {MAX_STORES} stores."})
    if _taken(db, name):
        raise HTTPException(status_code=409, detail={"code": "store_exists", "message": "You already have a store with that name."})
    s = ShopStoreDB(name=name, position=count)
    db.add(s)
    db.commit()
    db.refresh(s)
    return _out(s)


@router.patch("/{store_id}")
async def update_store(store_id: int, body: StoreUpdate, db: Session = Depends(get_db)):
    s = db.query(ShopStoreDB).filter(ShopStoreDB.id == store_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Store not found")
    sent = body.model_fields_set
    if "name" in sent:
        name = _clean_name(body.name)
        if _taken(db, name, but=s.id):
            raise HTTPException(status_code=409, detail={"code": "store_exists", "message": "You already have a store with that name."})
        s.name = name
    if "aisle_order" in sent:
        order = body.aisle_order
        s.aisle_order = json.dumps(A.store_order(json.dumps(order))) if order else None
    db.commit()
    db.refresh(s)
    return _out(s)


@router.delete("/{store_id}")
async def delete_store(store_id: int, db: Session = Depends(get_db)):
    s = db.query(ShopStoreDB).filter(ShopStoreDB.id == store_id).first()
    if not s:
        raise HTTPException(status_code=404, detail="Store not found")
    db.query(ShoppingListDB).filter(ShoppingListDB.store_id == store_id).update({"store_id": None})
    db.query(ShopItemMemoryDB).filter(ShopItemMemoryDB.store_id == store_id).update({"store_id": None})
    db.delete(s)
    db.commit()
    return {"deleted": store_id}
