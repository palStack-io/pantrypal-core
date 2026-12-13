from datetime import datetime, date
from typing import List, Literal, Optional

from pydantic import BaseModel

class ItemCreate(BaseModel):
    barcode: Optional[str] = None
    name: str
    brand: Optional[str] = None
    image_url: Optional[str] = None
    category: str = "Uncategorized"
    location: str = "Basement Pantry"
    quantity: int = 1
    expiry_date: Optional[date] = None
    notes: Optional[str] = None
    manually_added: bool = False
    unit: Optional[str] = None
    package_quantity: Optional[float] = None
    package_unit: Optional[str] = None
    date_kind: Optional[Literal["best_before", "use_by"]] = None
    date_source: Optional[Literal["printed", "estimate", "opened", "freezer", "typed"]] = None
    foodkeeper_id: Optional[int] = None

class BulkItemCreate(BaseModel):
    items: List[ItemCreate]

class ItemUpdate(BaseModel):
    name: Optional[str] = None
    brand: Optional[str] = None
    category: Optional[str] = None
    location: Optional[str] = None
    quantity: Optional[int] = None
    expiry_date: Optional[date] = None
    notes: Optional[str] = None
    qr_label_generated: Optional[bool] = None
    unit: Optional[str] = None
    package_quantity: Optional[float] = None
    package_unit: Optional[str] = None
    date_kind: Optional[Literal["best_before", "use_by"]] = None
    date_source: Optional[Literal["printed", "estimate", "opened", "freezer", "typed"]] = None

class ItemResponse(BaseModel):
    id: int
    barcode: Optional[str]
    name: str
    brand: Optional[str]
    image_url: Optional[str]
    # Optional: rows written before these columns had defaults can hold null, and one such row must not 500 the list.
    category: Optional[str] = None
    location: Optional[str] = None
    quantity: Optional[int] = None
    expiry_date: Optional[date]
    notes: Optional[str]
    manually_added: Optional[bool] = False
    qr_label_generated: Optional[bool] = False
    added_date: Optional[datetime] = None
    updated_date: Optional[datetime] = None
    unit: Optional[str] = None
    package_quantity: Optional[float] = None
    package_unit: Optional[str] = None
    date_kind: Optional[str] = None
    date_source: Optional[str] = None
    foodkeeper_id: Optional[int] = None
    opened_on: Optional[date] = None
    frozen_on: Optional[date] = None
    undo_action: Optional[str] = None
    # The item picture's key (hosted's catalogue pictures). Always null until item pictures arrive; the web card
    # draws the category icon for null.
    picture_key: Optional[str] = None
    picture_hidden: Optional[bool] = None

    class Config:
        from_attributes = True

class ShoppingListCreate(BaseModel):
    name: str
    brand: Optional[str] = None
    category: str = "Uncategorized"
    quantity: int = 1
    notes: Optional[str] = None
    inventory_item_id: Optional[int] = None

class ShoppingListUpdate(BaseModel):
    name: Optional[str] = None
    brand: Optional[str] = None
    category: Optional[str] = None
    quantity: Optional[int] = None
    notes: Optional[str] = None
    checked: Optional[bool] = None

class ShoppingListResponse(BaseModel):
    id: int
    name: str
    brand: Optional[str]
    category: str
    quantity: int
    notes: Optional[str]
    checked: bool
    inventory_item_id: Optional[int]
    added_date: datetime
    updated_date: datetime
    checked_date: Optional[datetime]

    class Config:
        from_attributes = True
