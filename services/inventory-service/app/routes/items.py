from datetime import datetime, date
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app import catalog
from app import estimates as EST
from app import foodkeeper as FK
from app import item_dates as D

from app.categorize import auto_categorize
from app.db import get_db
from app.expiry import apply_expiry_filter, apply_item_order
from app.models import ItemDB, PictureReportDB
from app.schemas import BulkItemCreate, ItemCreate, ItemResponse, ItemUpdate

router = APIRouter()


def _category(data: dict) -> str:
    if not data.get("category") or data["category"] == "Uncategorized":
        return auto_categorize(data.get("name", ""))
    return data["category"]


def _remember(db: Session, data: dict) -> None:
    """A barcode add teaches the catalog what the product is (and its FoodKeeper match, if the date was estimated)."""
    fk = data.get("foodkeeper_id") if data.get("date_source") == "estimate" else None
    if fk:
        # Keep a match only when the server's own FoodKeeper match for this name, category and place is the same
        # product: a client can never teach the catalog a different one.
        own = FK.estimate(data.get("name", ""), data.get("category"), data.get("location"))
        if not own or own["product"]["id"] != fk:
            fk = None
    catalog.remember(db, data.get("barcode"), data.get("name", ""), data.get("brand"), data.get("category"), fk)


@router.post("/items", response_model=ItemResponse)
async def create_item(item: ItemCreate, db: Session = Depends(get_db)):
    data = item.model_dump()
    data["category"] = _category(data)
    db_item = ItemDB(**data)
    db.add(db_item)
    _remember(db, data)
    db.commit()
    db.refresh(db_item)
    return db_item


@router.post("/items/bulk", response_model=List[ItemResponse], status_code=201)
async def bulk_create_items(payload: BulkItemCreate, db: Session = Depends(get_db)):
    """A reviewed list (typed list, barcode run) saved in one go."""
    created = []
    for item_data in payload.items:
        data = item_data.model_dump()
        data["category"] = _category(data)
        db_item = ItemDB(**data)
        db.add(db_item)
        _remember(db, data)
        db.flush()
        created.append(db_item)
    db.commit()
    for item in created:
        db.refresh(item)
    return created

@router.get("/items")
async def get_items(location: Optional[str] = None, category: Optional[str] = None, expiry: Optional[str] = None,
                    search: Optional[str] = None, sort: Optional[str] = None, limit: Optional[int] = None,
                    offset: int = 0, db: Session = Depends(get_db)):
    """List items, filtered on the server so filters cover the whole pantry, not one page.

    `expiry` is one of expired | expiring | fresh | none; `sort=expiry` orders by date, soonest first. An unknown value
    is ignored rather than rejected, so a stale bookmark still shows the pantry.
    """
    query = db.query(ItemDB)
    if location:
        query = query.filter(ItemDB.location == location)
    if category:
        query = query.filter(ItemDB.category == category)
    if expiry:
        query = apply_expiry_filter(query, expiry, ItemDB)
    if search:
        search_term = f"%{search}%"
        query = query.filter((ItemDB.name.ilike(search_term)) | (ItemDB.brand.ilike(search_term)) | (ItemDB.barcode.ilike(search_term)))
    query = apply_item_order(query, sort, ItemDB)
    if limit is not None:
        total = query.count()
        items = query.offset(offset).limit(limit).all()
        # Through ItemResponse, so computed fields (picture_key) are sent like they are on a single item.
        return {"items": [ItemResponse.model_validate(i) for i in items], "total": total, "limit": limit, "offset": offset}
    return [ItemResponse.model_validate(i) for i in query.all()]

@router.get("/items/expiring")
async def get_expiring_items(days: int = 7, db: Session = Depends(get_db)):
    """Get items expiring within specified days"""
    from datetime import timedelta
    cutoff_date = date.today() + timedelta(days=days)
    items = db.query(ItemDB).filter(
        ItemDB.expiry_date.isnot(None),
        ItemDB.expiry_date <= cutoff_date
    ).order_by(ItemDB.expiry_date).all()
    return [ItemResponse.model_validate(i) for i in items]

class EstimateLine(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    barcode: Optional[str] = None
    category: Optional[str] = None
    location: Optional[str] = None
    receipt_price_cents: Optional[int] = Field(default=None, ge=1, le=10_000_000)
    receipt_quantity: Optional[int] = Field(default=None, ge=1, le=1000)
    shelf_life_days: Optional[int] = Field(default=None, ge=0, le=3650)
    date_kind: Optional[Literal["best_before", "use_by"]] = None


class EstimatesIn(BaseModel):
    lines: List[EstimateLine] = Field(max_length=100)


@router.post("/items/estimates")
async def estimate_lines(body: EstimatesIn, db: Session = Depends(get_db)):
    """The "about" price and date for each line of a shop, in order (`app/estimates.py`)."""
    today = date.today()
    out = []
    for ln in body.lines:
        d = ln.model_dump()
        d["category"] = _category(d)
        # A typed line arrives with just a name: the place follows the category, and both go back so the review list
        # shows (and saves) what the estimate assumed.
        d["location"] = d.get("location") or EST.default_place(d["category"])
        out.append({**EST.estimate_line(db, d, today), "category": d["category"], "location": d["location"]})
    return {"lines": out}


@router.get("/items/date-estimate")
async def date_estimate(name: str, category: Optional[str] = None, location: Optional[str] = None):
    """USDA FoodKeeper's "about" date for a new item, or {"estimate": null} when we are not sure."""
    est = FK.estimate(name, _category({"name": name, "category": category}), location)
    if not est:
        return {"estimate": None}
    d = FK.estimated_date(est, date.today())
    return {"estimate": {**est, "expiry_date": d.isoformat() if d else None, "source": "USDA FoodKeeper"}}


@router.get("/items/picture-key")
async def picture_key_for(name: str, foodkeeper_id: Optional[int] = None):
    """The shipped pantry picture a new item with this name would get (the add form's preview), or null."""
    from app.pictures import picture_key
    return {"picture_key": picture_key(name.strip()[:200], foodkeeper_id) if name.strip() else None}


def _item_or_404(item_id: int, db: Session) -> ItemDB:
    item = db.query(ItemDB).filter(ItemDB.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    return item


class PictureReport(BaseModel):
    reason: Literal["not_this_item", "looks_off"]


@router.post("/items/{item_id}/picture-report")
async def report_picture(item_id: int, body: PictureReport, db: Session = Depends(get_db)):
    """'Wrong picture': this item shows its category icon from now on, and the report is kept so the catalogue can be
    fixed. The shipped picture is never withheld for every item automatically."""
    item = _item_or_404(item_id, db)
    db.add(PictureReportDB(item_id=item.id, name=item.name, picture_key=item.picture_key, reason=body.reason))
    item.picture_hidden = True
    db.commit()
    db.refresh(item)
    return ItemResponse.model_validate(item).model_dump(mode="json")


@router.delete("/items/{item_id}/picture-report")
async def unhide_picture(item_id: int, db: Session = Depends(get_db)):
    """Show the shipped picture again on this item. The report stays: it still tells us something."""
    item = _item_or_404(item_id, db)
    item.picture_hidden = False
    db.commit()
    db.refresh(item)
    return ItemResponse.model_validate(item).model_dump(mode="json")


class ItemPhoto(BaseModel):
    # Only the gateway's own item-photo path, never an arbitrary URL (no tracking pixels, no other hosts).
    image_url: Optional[str] = Field(default=None, pattern=r"^/api/images/item/\d+(\?v=\d+)?$")


@router.put("/items/{item_id}/photo")
async def set_item_photo(item_id: int, body: ItemPhoto, db: Session = Depends(get_db)):
    """The household's own photo of this item (the gateway stores the file, then calls this). None removes it."""
    item = _item_or_404(item_id, db)
    item.image_url = body.image_url
    db.commit()
    db.refresh(item)
    return ItemResponse.model_validate(item).model_dump(mode="json")


def _state_change(item_id: int, db: Session, change) -> dict:
    item = db.query(ItemDB).filter(ItemDB.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    try:
        result = change(item)
    except D.Refused as refused:
        raise HTTPException(status_code=409, detail=refused.code)
    db.commit()
    db.refresh(item)
    return {"item": ItemResponse.model_validate(item).model_dump(mode="json"), "date_changed": result["moved"],
            "keep_in_fridge": bool(result.get("keep_in_fridge"))}


@router.post("/items/{item_id}/opened")
async def item_opened(item_id: int, db: Session = Depends(get_db)):
    """"Opened it": the date can only come forward. 409 already_opened."""
    return _state_change(item_id, db, lambda i: D.mark_opened(i, date.today()))


@router.post("/items/{item_id}/frozen")
async def item_frozen(item_id: int, db: Session = Depends(get_db)):
    """"Moved to the freezer". 409 not_recommended | past_use_by | past_date | already_frozen; nothing changes."""
    return _state_change(item_id, db, lambda i: D.mark_frozen(i, date.today()))


@router.post("/items/{item_id}/undo-date")
async def item_undo_date(item_id: int, db: Session = Depends(get_db)):
    """Put back what the last "Opened it" or "Moved to the freezer" changed. 409 nothing_to_undo."""
    return _state_change(item_id, db, lambda i: {"moved": bool(D.undo(i))})


@router.get("/items/{item_id}", response_model=ItemResponse)
async def get_item(item_id: int, db: Session = Depends(get_db)):
    item = db.query(ItemDB).filter(ItemDB.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    return item

@router.put("/items/{item_id}", response_model=ItemResponse)
async def update_item(item_id: int, item_update: ItemUpdate, db: Session = Depends(get_db)):
    db_item = db.query(ItemDB).filter(ItemDB.id == item_id).first()
    if not db_item:
        raise HTTPException(status_code=404, detail="Item not found")
    update_data = item_update.dict(exclude_unset=True)
    for field, value in update_data.items():
        setattr(db_item, field, value)
    if "expiry_date" in update_data or "location" in update_data:
        db_item.prev_state = None      # a hand edit wins: undo must not overwrite it
    db_item.updated_date = datetime.utcnow()
    db.commit()
    db.refresh(db_item)
    return db_item

@router.delete("/items/{item_id}")
async def delete_item(item_id: int, db: Session = Depends(get_db)):
    db_item = db.query(ItemDB).filter(ItemDB.id == item_id).first()
    if not db_item:
        raise HTTPException(status_code=404, detail="Item not found")
    db.delete(db_item)
    db.commit()
    return {"message": "Item deleted successfully", "id": item_id}
