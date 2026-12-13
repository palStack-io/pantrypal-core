from datetime import datetime, date
from typing import Optional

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

class ItemUpdate(BaseModel):
    name: Optional[str] = None
    brand: Optional[str] = None
    category: Optional[str] = None
    location: Optional[str] = None
    quantity: Optional[int] = None
    expiry_date: Optional[date] = None
    notes: Optional[str] = None
    qr_label_generated: Optional[bool] = None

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
    # The item picture's key (hosted's catalogue pictures). Always null until item pictures arrive; the web card
    # draws the category icon for null.
    picture_key: Optional[str] = None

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
