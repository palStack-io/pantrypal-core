from datetime import datetime

from sqlalchemy import Column, Integer, String, DateTime, Boolean, Date, Float, Index, Text, UniqueConstraint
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
    # Amounts and dates (ported from hosted pantryPal): what one of it is, which kind of date it carries and where the
    # date came from, the FoodKeeper product an estimate matched, opened and frozen days, and what the last "Opened it"
    # or "Moved to the freezer" changed (prev_state), so one tap can undo it.
    unit = Column(String, nullable=True)
    package_quantity = Column(Float, nullable=True)
    package_unit = Column(String, nullable=True)
    date_kind = Column(String, nullable=True)          # best_before | use_by
    date_source = Column(String, nullable=True)        # printed | estimate | opened | freezer | typed
    foodkeeper_id = Column(Integer, nullable=True)
    opened_on = Column(Date, nullable=True)
    frozen_on = Column(Date, nullable=True)
    prev_state = Column(String, nullable=True)
    picture_hidden = Column(Boolean, default=False, nullable=True)   # "Wrong picture" on this item

    @property
    def picture_key(self):
        """The shipped pantry picture this item shows (app/pictures.py), or None: the client then draws the category
        icon. None too when someone said it was the wrong picture."""
        if self.picture_hidden:
            return None
        from app.pictures import picture_key
        return picture_key(self.name, self.foodkeeper_id)

    @property
    def undo_action(self):
        """"opened" or "frozen" when the last of those can still be undone."""
        if not self.prev_state:
            return None
        try:
            import json
            return json.loads(self.prev_state).get("action")
        except ValueError:
            return None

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
    # Store aisles: both null = any store, aisle guessed from the name (app/aisles.py).
    store_id = Column(Integer, nullable=True)
    aisle = Column(String, nullable=True)
    # Offline adds: the id the browser gave the item, so an add sent again after a lost answer returns the same row
    # instead of a second one. Unique; null for everything else (NULLs never clash).
    client_id = Column(String(64), nullable=True)

    __table_args__ = (Index("ux_shopping_list_client", "client_id", unique=True),)


class ShopStoreDB(Base):
    """A shop the household buys from, with its own aisle order (JSON list of aisle keys; null = the default walk)."""
    __tablename__ = "shop_stores"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    position = Column(Integer, default=0)
    aisle_order = Column(Text, nullable=True)
    created_date = Column(DateTime, default=datetime.utcnow)


class ShopItemMemoryDB(Base):
    """Where the household last said an item is bought: its store (null = any) and aisle. One row per item name."""
    __tablename__ = "shop_item_memory"
    __table_args__ = (UniqueConstraint("name_key", name="uq_shop_item_memory"),)
    id = Column(Integer, primary_key=True)
    name_key = Column(String, nullable=False)
    store_id = Column(Integer, nullable=True)
    aisle = Column(String, nullable=True)
    updated_date = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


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


class ItemPriceDB(Base):
    """What was paid: one row per purchase, typed or from a list. Integer cents. `name_key` is the normalised name, so
    "you paid ... last time" finds an item bought again under a new id. (Hosted's table, without the pantry id: Core
    has one household.)"""
    __tablename__ = "item_prices"
    id = Column(Integer, primary_key=True, index=True)
    item_id = Column(Integer, nullable=True, index=True)
    name = Column(String, nullable=False)
    name_key = Column(String, nullable=False, index=True)
    barcode = Column(String, nullable=True, index=True)
    store = Column(String, nullable=True)
    quantity = Column(Integer, nullable=False, default=1)
    unit_price_cents = Column(Integer, nullable=False)
    line_total_cents = Column(Integer, nullable=True)
    currency = Column(String, nullable=False, default="USD")
    source = Column(String, nullable=False)              # receipt | typed
    bought_on = Column(Date, nullable=False)
    user_id = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class CatalogDB(Base):
    """What a barcode is: the name, brand and category it was saved with, and the FoodKeeper product an estimate for
    it matched, so a later scan of the same product knows. Product facts only."""
    __tablename__ = "product_catalog"
    barcode = Column(String, primary_key=True)
    name = Column(String, nullable=False)
    brand = Column(String, nullable=True)
    category = Column(String, nullable=True)
    foodkeeper_id = Column(Integer, nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class PictureReportDB(Base):
    """'Wrong picture' on an item: what the item was called and which shipped picture it showed, so the catalogue can be
    fixed (an alias, a re-render, withholding). No person. Never acted on automatically."""
    __tablename__ = "picture_reports"
    id = Column(Integer, primary_key=True, index=True)
    item_id = Column(Integer, nullable=True)
    name = Column(String, nullable=False)
    picture_key = Column(String, nullable=True, index=True)
    reason = Column(String, nullable=False)          # not_this_item | looks_off
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class ItemOutcomeDB(Base):
    """What happened to an item, as said in the check-in: used, tossed, some of each, kept (still good), skipped, or
    cooked with. One row per answer; never a score. The name and quantity are snapshots, so the week's summary still
    reads after the item is gone. Stays in this server's database; nothing is counted or sent anywhere."""
    __tablename__ = "item_outcomes"
    id = Column(Integer, primary_key=True, index=True)
    item_id = Column(Integer, nullable=True)
    name = Column(String, nullable=False)
    quantity = Column(Integer, nullable=True)
    expiry_date = Column(Date, nullable=True)
    outcome = Column(String, nullable=False)
    user_id = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)
