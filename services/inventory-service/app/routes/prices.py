"""What was paid: record a price, and "you paid ... last time". Ported from pantrypal_premium 6d1214c:
services/inventory-service/app/routes/prices.py, without the pantry id."""
from datetime import date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app import prices as P
from app.db import get_db
from app.models import ItemDB

router = APIRouter(prefix="/prices")


class PriceIn(BaseModel):
    item_id: Optional[int] = None
    name: str
    barcode: Optional[str] = None
    store: Optional[str] = None
    quantity: int = Field(default=1, ge=1, le=1000)
    unit_price_cents: Optional[int] = Field(default=None, ge=1, le=1_000_000)
    line_total_cents: Optional[int] = Field(default=None, ge=1, le=10_000_000)
    currency: str = "USD"
    source: str = "typed"
    bought_on: Optional[date] = None


class PricesIn(BaseModel):
    prices: List[PriceIn]
    user_id: Optional[str] = None


@router.post("", status_code=201)
async def add_prices(body: PricesIn, db: Session = Depends(get_db)):
    """Record what was paid. Item ids must exist."""
    ids = {p.item_id for p in body.prices if p.item_id}
    if ids:
        known = {i for (i,) in db.query(ItemDB.id).filter(ItemDB.id.in_(ids))}
        if ids - known:
            raise HTTPException(status_code=404, detail="Item not found")
    made = P.record(db, [p.model_dump() for p in body.prices], body.user_id, date.today())
    return {"recorded": len(made)}


@router.get("/last")
async def last(item_id: Optional[int] = None, name: Optional[str] = None, barcode: Optional[str] = None,
               db: Session = Depends(get_db)):
    """The last price for an item (by id, then barcode, then name), or {"price": null}."""
    return {"price": P.view(P.last_price(db, item_id=item_id, name=name, barcode=barcode))}


@router.get("/by-store")
async def by_store(name: str = "", db: Session = Depends(get_db)):
    """What the household last paid for this thing at each store, newest first (at most 5, the last year)."""
    return {"stores": [P.view(r) for r in P.by_store(db, name=name[:200], today=date.today())]}
