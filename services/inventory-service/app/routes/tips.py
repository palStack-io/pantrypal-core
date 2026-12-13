"""Keep it longer (2026-12-08): storage tips. Rules in `app/tips.py`; data `app/data/tips.json`.

- GET /tips                  every tip (the Make food last page); no pantry data, but still behind the gateway's session
- GET /tips/items/{item_id}  one item's card: FoodKeeper times, up to 3 tips, what freezing would do
- GET /tips/quick?ids=1,2    the Expiring soon line for each of these items (this pantry's only; others are left out)
- GET /tips/mine?limit=3     the soonest-dated items in this pantry that have something worth saying
"""
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app import foodkeeper as FK
from app import item_dates as D
from app import tips as TP
from app.db import get_db
from app.models import ItemDB

router = APIRouter(prefix="/tips")

MAX_IDS = 100
MAX_MINE = 6


def _quick(item: ItemDB, today: date) -> Optional[dict]:
    return TP.quick(item.name, item.location, item.expiry_date, item.date_kind, D.product_for(item), today)


@router.get("")
async def list_tips():
    return {"tips": [TP.public(t) for t in TP.all_tips()]}


@router.get("/items/{item_id}")
async def item_tips(item_id: int, db: Session = Depends(get_db)):
    item = db.query(ItemDB).filter(ItemDB.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    today = date.today()
    p = D.product_for(item)
    return {
        "item_id": item.id,
        "product": FK._public(p) if p else None,
        "storage": TP.storage(p),
        "tips": [TP.public(t) for t in TP.for_item(item.name, p)],
        "freeze": TP.freeze_line(item.location, item.expiry_date, item.date_kind, p, today),
        "source": "USDA FoodKeeper" if p else None,
    }


@router.get("/quick")
async def quick_tips(ids: str = Query("", max_length=1200), db: Session = Depends(get_db)):
    try:
        wanted = [int(x) for x in ids.split(",") if x.strip()][:MAX_IDS]
    except ValueError:
        raise HTTPException(status_code=422, detail="ids must be numbers")
    if not wanted:
        return {"items": {}}
    today = date.today()
    rows = db.query(ItemDB).filter(ItemDB.id.in_(wanted)).all()
    return {"items": {str(i.id): q for i in rows if (q := _quick(i, today))}}


@router.get("/mine")
async def my_tips(limit: int = Query(3, ge=1, le=MAX_MINE), db: Session = Depends(get_db)):
    today = date.today()
    rows = (db.query(ItemDB)
            .filter(ItemDB.expiry_date.isnot(None), ItemDB.expiry_date >= today)
            .order_by(ItemDB.expiry_date.asc(), ItemDB.id.asc()).limit(60).all())
    out = []
    for i in rows:
        if FK.place_of(i.location) == "freezer":
            continue
        q = _quick(i, today)
        if q:
            out.append({"item_id": i.id, "name": i.name, "expiry_date": i.expiry_date.isoformat(), "quick": q})
        if len(out) >= limit:
            break
    return {"items": out}
