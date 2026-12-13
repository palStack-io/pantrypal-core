from datetime import date, datetime, timedelta
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import ItemDB, ShoppingListDB
from app.routes.shopping_stores import apply_choice, present
from app.schemas import ShoppingListCreate, ShoppingListResponse, ShoppingListUpdate

router = APIRouter(prefix="/shopping-list")


@router.post("", response_model=ShoppingListResponse)
async def create_shopping_list_item(item: ShoppingListCreate, db: Session = Depends(get_db)):
    """Add an item to the shopping list"""
    # An add sent again (offline queue, lost answer) returns the row the first one made.
    if item.client_id:
        same = _by_client_id(db, item.client_id)
        if same:
            return present(same)
    db_item = ShoppingListDB(**item.model_dump(exclude={"store_id", "aisle"}))
    apply_choice(db, db_item, item.model_fields_set, item.store_id, item.aisle, new=True)
    db.add(db_item)
    try:
        db.commit()
    except IntegrityError:
        # Two copies of the same add arrived together: the other one won, return its row.
        db.rollback()
        same = _by_client_id(db, item.client_id) if item.client_id else None
        if not same:
            raise
        return present(same)
    db.refresh(db_item)
    return present(db_item)


def _by_client_id(db: Session, client_id: str):
    return db.query(ShoppingListDB).filter(ShoppingListDB.client_id == client_id).first()


@router.get("", response_model=List[ShoppingListResponse])
async def get_shopping_list(include_checked: bool = False, db: Session = Depends(get_db)):
    """Get all shopping list items"""
    query = db.query(ShoppingListDB)
    if not include_checked:
        query = query.filter(ShoppingListDB.checked == False)
    # Newest first, id breaking a tie, so a list read twice comes back in the same order (live refresh compares them).
    return [present(i) for i in query.order_by(ShoppingListDB.added_date.desc(), ShoppingListDB.id.desc()).all()]


# Declared before the /{item_id} routes: FastAPI matches in order, and "clear-checked" is not an int.
@router.delete("/clear-checked")
async def clear_checked_items(db: Session = Depends(get_db)):
    """Delete all checked items from shopping list"""
    query = db.query(ShoppingListDB).filter(ShoppingListDB.checked == True)
    deleted = query.delete()
    db.commit()
    return {"message": f"Cleared {deleted} checked items", "deleted_count": deleted}


@router.get("/{item_id}", response_model=ShoppingListResponse)
async def get_shopping_list_item(item_id: int, db: Session = Depends(get_db)):
    """Get a specific shopping list item"""
    query = db.query(ShoppingListDB).filter(ShoppingListDB.id == item_id)
    item = query.first()
    if not item:
        raise HTTPException(status_code=404, detail="Shopping list item not found")
    return present(item)


@router.put("/{item_id}", response_model=ShoppingListResponse)
async def update_shopping_list_item(item_id: int, item_update: ShoppingListUpdate, db: Session = Depends(get_db)):
    """Update a shopping list item"""
    query = db.query(ShoppingListDB).filter(ShoppingListDB.id == item_id)
    db_item = query.first()
    if not db_item:
        raise HTTPException(status_code=404, detail="Shopping list item not found")

    update_data = item_update.model_dump(exclude_unset=True)
    choice = {k: update_data.pop(k) for k in ("store_id", "aisle") if k in update_data}
    apply_choice(db, db_item, set(choice), choice.get("store_id"), choice.get("aisle"), new=False)
    if update_data.get('checked') == True and not db_item.checked:
        db_item.checked_date = datetime.utcnow()
    elif update_data.get('checked') == False:
        db_item.checked_date = None

    for field, value in update_data.items():
        setattr(db_item, field, value)
    db_item.updated_date = datetime.utcnow()
    db.commit()
    db.refresh(db_item)
    return present(db_item)


@router.delete("/{item_id}")
async def delete_shopping_list_item(item_id: int, db: Session = Depends(get_db)):
    """Delete a shopping list item"""
    query = db.query(ShoppingListDB).filter(ShoppingListDB.id == item_id)
    db_item = query.first()
    if not db_item:
        raise HTTPException(status_code=404, detail="Shopping list item not found")
    db.delete(db_item)
    db.commit()
    return {"message": "Shopping list item deleted successfully", "id": item_id}


@router.post("/from-inventory/{inventory_id}", response_model=ShoppingListResponse)
async def add_from_inventory(inventory_id: int, db: Session = Depends(get_db)):
    """Add an item to shopping list from inventory"""
    inv_query = db.query(ItemDB).filter(ItemDB.id == inventory_id)
    inventory_item = inv_query.first()
    if not inventory_item:
        raise HTTPException(status_code=404, detail="Inventory item not found")

    sl_query = db.query(ShoppingListDB).filter(
        ShoppingListDB.inventory_item_id == inventory_id,
        ShoppingListDB.checked == False,
    )
    existing = sl_query.first()

    if existing:
        existing.quantity += 1
        existing.updated_date = datetime.utcnow()
        db.commit()
        db.refresh(existing)
        return present(existing)

    shopping_item = ShoppingListDB(
        name=inventory_item.name,
        brand=inventory_item.brand,
        category=inventory_item.category,
        quantity=1,
        notes=f"From inventory: {inventory_item.location}",
        inventory_item_id=inventory_id,
    )
    apply_choice(db, shopping_item, set(), None, None, new=True)
    db.add(shopping_item)
    db.commit()
    db.refresh(shopping_item)
    return present(shopping_item)


@router.post("/add-checked-to-inventory")
async def add_checked_to_inventory(request: Request, db: Session = Depends(get_db)):
    """Move all checked shopping list items to inventory.

    The destination location comes from the caller (the client sends whatever the
    user picked as their default); "Pantry" is the fallback, since not every
    household has a basement.
    """
    try:
        body = await request.json()
    except Exception:
        body = {}
    location = (body or {}).get("location") or "Pantry"

    query = db.query(ShoppingListDB).filter(ShoppingListDB.checked == True)
    checked_items = query.all()

    if not checked_items:
        return {"message": "No checked items to add", "added_count": 0}

    added_count = 0
    for shopping_item in checked_items:
        inventory_item = ItemDB(
            name=shopping_item.name,
            brand=shopping_item.brand,
            category=shopping_item.category,
            quantity=shopping_item.quantity,
            notes=shopping_item.notes,
            manually_added=True,
            location=location,
        )
        db.add(inventory_item)
        added_count += 1

    db.query(ShoppingListDB).filter(ShoppingListDB.checked == True).delete()

    db.commit()
    return {"message": f"Added {added_count} items to inventory", "added_count": added_count}


@router.post("/suggest-low-stock")
async def suggest_low_stock(db: Session = Depends(get_db)):
    """Add low stock and expiring items to shopping list"""
    base = db.query(ItemDB)

    low_stock_items = base.filter(ItemDB.quantity <= 1).all()
    cutoff_date = date.today() + timedelta(days=7)
    expiring_items = base.filter(
        ItemDB.expiry_date.isnot(None),
        ItemDB.expiry_date <= cutoff_date,
    ).all()

    items_to_add = {item.id: item for item in low_stock_items}
    items_to_add.update({item.id: item for item in expiring_items})

    added_count = 0
    for inventory_item in items_to_add.values():
        sl_q = db.query(ShoppingListDB).filter(
            ShoppingListDB.inventory_item_id == inventory_item.id,
            ShoppingListDB.checked == False,
        )
        if sl_q.first():
            continue

        low = ShoppingListDB(
            name=inventory_item.name,
            brand=inventory_item.brand,
            category=inventory_item.category,
            quantity=1,
            notes=f"Low stock/expiring: {inventory_item.location}",
            inventory_item_id=inventory_item.id,
        )
        apply_choice(db, low, set(), None, None, new=True)
        db.add(low)
        added_count += 1

    db.commit()
    return {"message": f"Added {added_count} items to shopping list", "added_count": added_count}
