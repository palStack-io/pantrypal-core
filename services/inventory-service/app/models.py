from datetime import datetime

from sqlalchemy import Column, Integer, String, DateTime, Boolean, Date
from sqlalchemy.ext.declarative import declarative_base

Base = declarative_base()

class ItemDB(Base):
    __tablename__ = "items"
    id = Column(Integer, primary_key=True, index=True)
    barcode = Column(String, index=True, nullable=True)
    name = Column(String, nullable=False)
    brand = Column(String, nullable=True)
    image_url = Column(String, nullable=True)
    category = Column(String, default="Uncategorized")
    location = Column(String, default="Basement Pantry")
    quantity = Column(Integer, default=1)
    expiry_date = Column(Date, nullable=True)
    notes = Column(String, nullable=True)
    manually_added = Column(Boolean, default=False)
    qr_label_generated = Column(Boolean, default=False)
    added_date = Column(DateTime, default=datetime.utcnow)
    updated_date = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class ShoppingListDB(Base):
    __tablename__ = "shopping_list"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    brand = Column(String, nullable=True)
    category = Column(String, default="Uncategorized")
    quantity = Column(Integer, default=1)
    notes = Column(String, nullable=True)
    checked = Column(Boolean, default=False)
    inventory_item_id = Column(Integer, nullable=True)
    added_date = Column(DateTime, default=datetime.utcnow)
    updated_date = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    checked_date = Column(DateTime, nullable=True)

class CategoryDB(Base):
    __tablename__ = "categories"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, nullable=False)
    emoji = Column(String, default="📦")
    sort_order = Column(Integer, default=0)
    user_defined = Column(Boolean, default=False)

class LocationDB(Base):
    __tablename__ = "locations"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, unique=True, nullable=False)
    emoji = Column(String, default="📍")
