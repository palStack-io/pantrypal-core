from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app import checkin as C
from app.db import get_db
from app.models import ItemDB

router = APIRouter(prefix="/checkin")


class CookedUse(BaseModel):
    quantity: int = Field(default=1, ge=1, le=1000)
    user_id: Optional[str] = None


class Answer(BaseModel):
    outcome: str
    new_expiry: Optional[date] = None
    user_id: Optional[str] = None


def _view(i: ItemDB, today: date) -> dict:
    return {"id": i.id, "name": i.name, "brand": i.brand, "quantity": i.quantity, "unit": i.unit, "location": i.location,
            "category": i.category, "image_url": i.image_url, "picture_key": i.picture_key, "date_kind": i.date_kind,
            "expiry_date": i.expiry_date.isoformat() if i.expiry_date else None,
            "days_past": (today - i.expiry_date).days if i.expiry_date else None}


@router.get("")
async def list_due(db: Session = Depends(get_db)):
    """The items waiting for a check-in, oldest date first."""
    today = date.today()
    items = C.due(db, today)
    return {"count": len(items), "items": [_view(i, today) for i in items]}


@router.get("/week")
async def this_week(start: Optional[date] = None, db: Session = Depends(get_db)):
    """The pantry's "used in time" week (roadmap 5e). `start` is any day of the week wanted; default this week."""
    # The week is UTC, like the answers' created_at: a local date put Sunday evening answers in the wrong week.
    return C.week(db, C.week_start(start or datetime.utcnow().date()))


@router.post("/cooked/{item_id}")
async def cooked(item_id: int, body: CookedUse, db: Session = Depends(get_db)):
    """Cooking from the plan took some of this item: take it out and log it as used (the gateway's cook route)."""
    item = db.query(ItemDB).filter(ItemDB.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    left = max(0, int(item.quantity or 0) - max(1, int(body.quantity or 1)))
    row = C.use_in_cooking(db, item, body.quantity, body.user_id)
    return {"id": row.id, "item_id": item_id, "used": row.quantity, "left": left, "name": row.name}


@router.post("/{item_id}")
async def answer(item_id: int, body: Answer, db: Session = Depends(get_db)):
    if body.outcome not in C.OUTCOMES:
        raise HTTPException(status_code=400, detail="Unknown answer")
    item = db.query(ItemDB).filter(ItemDB.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    if body.outcome == "kept" and item.date_kind == "use_by":
        # a use-by date is about safety: it is never "still good" (roadmap 5f)
        raise HTTPException(status_code=409, detail="use_by")
    if body.new_expiry and body.outcome == "kept" and body.new_expiry < date.today():
        raise HTTPException(status_code=400, detail="The new date is in the past")
    row = C.record(db, item, body.outcome, body.user_id, body.new_expiry)
    return {"id": row.id, "item_id": item_id, "outcome": row.outcome}
