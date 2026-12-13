from datetime import datetime, date
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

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
    # The shipped pantry picture's key (ItemDB.picture_key, app/pictures.py), or null: the web card then draws the
    # category icon.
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
    store_id: Optional[int] = None
    aisle: Optional[str] = None
    # Offline adds: the browser's id for this item; sending the same one again returns the first row.
    client_id: Optional[str] = Field(None, max_length=64)

    @field_validator("client_id")
    @classmethod
    def _blank_client_id_is_none(cls, v):
        # "" would be one shared id under the unique index: two adds sending it would clash (500).
        return (v or "").strip() or None

class ShoppingListUpdate(BaseModel):
    name: Optional[str] = None
    brand: Optional[str] = None
    category: Optional[str] = None
    quantity: Optional[int] = None
    notes: Optional[str] = None
    checked: Optional[bool] = None
    store_id: Optional[int] = None
    aisle: Optional[str] = None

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
    store_id: Optional[int] = None
    # The aisle to show: the household's choice when there is one (aisle_set), else the guess from app/aisles.py.
    aisle: Optional[str] = None
    aisle_set: bool = False
    client_id: Optional[str] = None

    class Config:
        from_attributes = True
