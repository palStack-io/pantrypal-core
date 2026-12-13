"""
The product catalog (research wave 5, PANTRYPAL_ROADMAP 5f): one row per barcode, so a later scan of the same product
knows what it is and which USDA FoodKeeper product its date estimate matched, even when the barcode's own name is a
brand name FoodKeeper would never match ("Chobani Greek Yogurt Plain"). Filled as people add items; product facts
only, nothing about a pantry or a person, so it is the same table for everyone.
"""
from datetime import datetime
from typing import Optional

from sqlalchemy.orm import Session

from app.models import CatalogDB


def remember(db: Session, barcode: Optional[str], name: str, brand: Optional[str], category: Optional[str],
             foodkeeper_id: Optional[int] = None) -> None:
    """Upsert a barcode. A stored FoodKeeper product is kept unless a new one is given. No commit (the caller's)."""
    barcode = (barcode or "").strip()
    if not barcode or not (name or "").strip():
        return
    row = db.get(CatalogDB, barcode)
    if row is None:
        db.add(CatalogDB(barcode=barcode, name=name.strip(), brand=brand, category=category,
                         foodkeeper_id=foodkeeper_id))
        return
    row.name, row.brand, row.category = name.strip(), brand or row.brand, category or row.category
    if foodkeeper_id:
        row.foodkeeper_id = foodkeeper_id
    row.updated_at = datetime.utcnow()


def lookup(db: Session, barcode: Optional[str]) -> Optional[dict]:
    barcode = (barcode or "").strip()
    row = db.get(CatalogDB, barcode) if barcode else None
    if row is None:
        return None
    return {"barcode": row.barcode, "name": row.name, "brand": row.brand, "category": row.category,
            "foodkeeper_id": row.foodkeeper_id}
