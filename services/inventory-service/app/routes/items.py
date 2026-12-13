from datetime import datetime, date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.categorize import auto_categorize
from app.db import get_db
from app.expiry import apply_expiry_filter, apply_item_order
from app.models import ItemDB
from app.schemas import ItemCreate, ItemResponse, ItemUpdate

router = APIRouter()

@router.post("/items", response_model=ItemResponse)
async def create_item(item: ItemCreate, db: Session = Depends(get_db)):
    data = item.model_dump()
    if not data.get("category") or data["category"] == "Uncategorized":
        data["category"] = auto_categorize(data.get("name", ""))
    db_item = ItemDB(**data)
    db.add(db_item)
    db.commit()
    db.refresh(db_item)
    return db_item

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
