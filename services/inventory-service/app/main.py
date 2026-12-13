from fastapi import FastAPI, HTTPException, Depends, Request
from fastapi.responses import StreamingResponse, JSONResponse
from sqlalchemy import create_engine, Column, Integer, String, DateTime, Boolean, Date
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, Session
from datetime import datetime, date, timedelta
from typing import Optional, List
from pydantic import BaseModel
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
import os
import csv
import io
import logging

from app.models import Base, ItemDB, ShoppingListDB, CategoryDB, LocationDB
from app.db import DATABASE_URL, engine, SessionLocal, get_db, run_migrations
from app.schemas import ItemCreate, ItemUpdate, ItemResponse, ShoppingListCreate, ShoppingListUpdate, ShoppingListResponse
from app.categorize import CATEGORIES_SEED, auto_categorize
from app.seed import seed_categories, seed_locations, seed_demo_inventory, DEMO_MODE, DEMO_INVENTORY_ITEMS, LOCATIONS_SEED

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="PantryPal Inventory Service", version="1.0.0")

INTERNAL_SERVICE_TOKEN = os.getenv("INTERNAL_SERVICE_TOKEN", "")

@app.middleware("http")
async def verify_internal_token(request: Request, call_next):
    if request.url.path == "/health":
        return await call_next(request)
    if INTERNAL_SERVICE_TOKEN:
        if request.headers.get("X-Internal-Token", "") != INTERNAL_SERVICE_TOKEN:
            return JSONResponse(status_code=403, content={"detail": "Forbidden"})
    return await call_next(request)


BACKUP_ENABLED = os.getenv("BACKUP_ENABLED", "false").lower() == "true"
BACKUP_SCHEDULE = os.getenv("BACKUP_SCHEDULE", "0 2 * * *")
BACKUP_RETENTION_DAYS = int(os.getenv("BACKUP_RETENTION_DAYS", "7"))
BACKUP_PATH = os.getenv("BACKUP_PATH", "/app/backups")


@app.get("/health")
async def health_check():
    return {"status": "healthy", "service": "inventory-service", "timestamp": datetime.utcnow().isoformat()}

@app.post("/items", response_model=ItemResponse)
async def create_item(item: ItemCreate, db: Session = Depends(get_db)):
    data = item.model_dump()
    if not data.get("category") or data["category"] == "Uncategorized":
        data["category"] = auto_categorize(data.get("name", ""))
    db_item = ItemDB(**data)
    db.add(db_item)
    db.commit()
    db.refresh(db_item)
    return db_item

@app.get("/items")
async def get_items(location: Optional[str] = None, search: Optional[str] = None, limit: Optional[int] = None, offset: int = 0, db: Session = Depends(get_db)):
    query = db.query(ItemDB)
    if location:
        query = query.filter(ItemDB.location == location)
    if search:
        search_term = f"%{search}%"
        query = query.filter((ItemDB.name.ilike(search_term)) | (ItemDB.brand.ilike(search_term)) | (ItemDB.barcode.ilike(search_term)))
    query = query.order_by(ItemDB.updated_date.desc())
    if limit is not None:
        total = query.count()
        items = query.offset(offset).limit(limit).all()
        return {"items": items, "total": total, "limit": limit, "offset": offset}
    return query.all()

@app.get("/items/expiring")
async def get_expiring_items(days: int = 7, db: Session = Depends(get_db)):
    """Get items expiring within specified days"""
    from datetime import timedelta
    cutoff_date = date.today() + timedelta(days=days)
    items = db.query(ItemDB).filter(
        ItemDB.expiry_date.isnot(None),
        ItemDB.expiry_date <= cutoff_date
    ).order_by(ItemDB.expiry_date).all()
    return items

@app.get("/items/{item_id}", response_model=ItemResponse)
async def get_item(item_id: int, db: Session = Depends(get_db)):
    item = db.query(ItemDB).filter(ItemDB.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    return item

@app.put("/items/{item_id}", response_model=ItemResponse)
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

@app.delete("/items/{item_id}")
async def delete_item(item_id: int, db: Session = Depends(get_db)):
    db_item = db.query(ItemDB).filter(ItemDB.id == item_id).first()
    if not db_item:
        raise HTTPException(status_code=404, detail="Item not found")
    db.delete(db_item)
    db.commit()
    return {"message": "Item deleted successfully", "id": item_id}

@app.get("/locations")
async def get_locations(db: Session = Depends(get_db)):
    db_locs = db.query(LocationDB).all()
    db_loc_map = {loc.name: loc for loc in db_locs}
    item_locs = {loc[0] for loc in db.query(ItemDB.location).distinct().all() if loc[0]}
    merged = set(db_loc_map.keys()) | item_locs
    result = []
    for name in sorted(merged):
        loc = db_loc_map.get(name)
        result.append({
            "id": loc.id if loc else None,
            "name": name,
            "emoji": loc.emoji if loc else "📍",
            "user_defined": loc is not None,
            "in_use": name in item_locs,
        })
    return {"locations": result, "count": len(result)}

@app.post("/locations")
async def create_location(body: dict, db: Session = Depends(get_db)):
    name = (body.get("name") or "").strip()
    emoji = (body.get("emoji") or "📍").strip()
    if not name:
        raise HTTPException(status_code=400, detail="name is required")
    existing = db.query(LocationDB).filter(LocationDB.name == name).first()
    if existing:
        raise HTTPException(status_code=409, detail="Location already exists")
    loc = LocationDB(name=name, emoji=emoji)
    db.add(loc)
    db.commit()
    db.refresh(loc)
    return {"id": loc.id, "name": loc.name, "emoji": loc.emoji}

@app.delete("/locations/{location_name}")
async def delete_location(location_name: str, db: Session = Depends(get_db)):
    loc = db.query(LocationDB).filter(LocationDB.name == location_name).first()
    if not loc:
        raise HTTPException(status_code=404, detail="Location not found")
    db.delete(loc)
    db.commit()
    return {"message": "Location deleted", "name": location_name}

@app.get("/categories")
async def get_categories(db: Session = Depends(get_db)):
    cats = db.query(CategoryDB).order_by(CategoryDB.sort_order).all()
    return [{"id": c.id, "name": c.name, "emoji": c.emoji, "sort_order": c.sort_order, "user_defined": c.user_defined} for c in cats]

@app.post("/categories")
async def create_category(body: dict, db: Session = Depends(get_db)):
    name = (body.get("name") or "").strip()
    emoji = (body.get("emoji") or "📦").strip()
    if not name:
        raise HTTPException(status_code=400, detail="name is required")
    existing = db.query(CategoryDB).filter(CategoryDB.name == name).first()
    if existing:
        raise HTTPException(status_code=409, detail="Category already exists")
    max_order = db.query(CategoryDB).count()
    cat = CategoryDB(name=name, emoji=emoji, sort_order=max_order + 1, user_defined=True)
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return {"id": cat.id, "name": cat.name, "emoji": cat.emoji, "sort_order": cat.sort_order, "user_defined": True}

@app.delete("/categories/{category_id}")
async def delete_category(category_id: int, db: Session = Depends(get_db)):
    cat = db.query(CategoryDB).filter(CategoryDB.id == category_id, CategoryDB.user_defined == True).first()
    if not cat:
        raise HTTPException(status_code=404, detail="User-defined category not found")
    db.delete(cat)
    db.commit()
    return {"message": "Category deleted", "id": category_id}

@app.get("/stats")
async def get_stats(db: Session = Depends(get_db)):
    total_items = db.query(ItemDB).count()
    locations = db.query(ItemDB.location).distinct().count()
    categories = db.query(ItemDB.category).distinct().count()
    total_quantity = db.query(ItemDB).with_entities(ItemDB.quantity).all()
    
    # Count expiring items (within 7 days)
    from datetime import timedelta
    cutoff_date = date.today() + timedelta(days=7)
    expiring_soon = db.query(ItemDB).filter(
        ItemDB.expiry_date.isnot(None),
        ItemDB.expiry_date <= cutoff_date
    ).count()
    
    return {
        "total_items": total_items,
        "total_quantity": sum(q[0] for q in total_quantity),
        "locations_count": locations,
        "categories_count": categories,
        "expiring_soon": expiring_soon,
        "manually_added_count": db.query(ItemDB).filter(ItemDB.manually_added == True).count()
    }

def escape_csv_field(value):
    if value is None:
        return ''
    value_str = str(value)
    if ',' in value_str or '"' in value_str or '\n' in value_str:
        value_str = value_str.replace('"', '""')
        return f'"{value_str}"'
    return value_str

def generate_csv_content(db: Session):
    items = db.query(ItemDB).order_by(ItemDB.updated_date.desc()).all()

    output = io.StringIO()
    writer = csv.writer(output)

    headers = ['Name', 'Barcode', 'Quantity', 'Location', 'Category', 'Expiry Date', 'Added Date', 'Notes']
    writer.writerow(headers)

    for item in items:
        row = [
            item.name or '',
            item.barcode or '',
            item.quantity or 1,
            item.location or '',
            item.category or '',
            item.expiry_date.isoformat() if item.expiry_date else '',
            item.added_date.isoformat() if item.added_date else '',
            item.notes or '',
        ]
        writer.writerow(row)

    return output.getvalue()

@app.get("/export/csv")
async def export_csv(db: Session = Depends(get_db)):
    csv_content = generate_csv_content(db)

    filename = f"pantrypal_export_{datetime.now().strftime('%Y-%m-%d_%H%M%S')}.csv"

    return StreamingResponse(
        io.StringIO(csv_content),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )

# ============================================================================
# SHOPPING LIST ENDPOINTS
# ============================================================================

@app.post("/shopping-list", response_model=ShoppingListResponse)
async def create_shopping_list_item(item: ShoppingListCreate, db: Session = Depends(get_db)):
    """Add an item to the shopping list"""
    db_item = ShoppingListDB(**item.model_dump())
    db.add(db_item)
    db.commit()
    db.refresh(db_item)
    return db_item

@app.get("/shopping-list", response_model=List[ShoppingListResponse])
async def get_shopping_list(include_checked: bool = False, db: Session = Depends(get_db)):
    """Get all shopping list items"""
    query = db.query(ShoppingListDB)
    if not include_checked:
        query = query.filter(ShoppingListDB.checked == False)
    items = query.order_by(ShoppingListDB.added_date.desc()).all()
    return items

@app.get("/shopping-list/{item_id}", response_model=ShoppingListResponse)
async def get_shopping_list_item(item_id: int, db: Session = Depends(get_db)):
    """Get a specific shopping list item"""
    item = db.query(ShoppingListDB).filter(ShoppingListDB.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Shopping list item not found")
    return item

@app.put("/shopping-list/{item_id}", response_model=ShoppingListResponse)
async def update_shopping_list_item(item_id: int, item_update: ShoppingListUpdate, db: Session = Depends(get_db)):
    """Update a shopping list item"""
    db_item = db.query(ShoppingListDB).filter(ShoppingListDB.id == item_id).first()
    if not db_item:
        raise HTTPException(status_code=404, detail="Shopping list item not found")

    update_data = item_update.dict(exclude_unset=True)

    # If marking as checked, set checked_date
    if update_data.get('checked') == True and not db_item.checked:
        db_item.checked_date = datetime.utcnow()
    elif update_data.get('checked') == False:
        db_item.checked_date = None

    for field, value in update_data.items():
        setattr(db_item, field, value)

    db_item.updated_date = datetime.utcnow()
    db.commit()
    db.refresh(db_item)
    return db_item

# Must be declared before DELETE /shopping-list/{item_id}, or FastAPI matches
# "clear-checked" as an item_id and rejects it with a 422.
@app.delete("/shopping-list/clear-checked")
async def clear_checked_items(db: Session = Depends(get_db)):
    """Delete all checked items from shopping list"""
    deleted = db.query(ShoppingListDB).filter(ShoppingListDB.checked == True).delete()
    db.commit()
    return {"message": f"Cleared {deleted} checked items", "deleted_count": deleted}

@app.delete("/shopping-list/{item_id}")
async def delete_shopping_list_item(item_id: int, db: Session = Depends(get_db)):
    """Delete a shopping list item"""
    db_item = db.query(ShoppingListDB).filter(ShoppingListDB.id == item_id).first()
    if not db_item:
        raise HTTPException(status_code=404, detail="Shopping list item not found")
    db.delete(db_item)
    db.commit()
    return {"message": "Shopping list item deleted successfully", "id": item_id}

@app.post("/shopping-list/from-inventory/{inventory_id}", response_model=ShoppingListResponse)
async def add_from_inventory(inventory_id: int, db: Session = Depends(get_db)):
    """Add an item to shopping list from inventory"""
    inventory_item = db.query(ItemDB).filter(ItemDB.id == inventory_id).first()
    if not inventory_item:
        raise HTTPException(status_code=404, detail="Inventory item not found")

    # Check if already in shopping list
    existing = db.query(ShoppingListDB).filter(
        ShoppingListDB.inventory_item_id == inventory_id,
        ShoppingListDB.checked == False
    ).first()

    if existing:
        # Update quantity instead of creating duplicate
        existing.quantity += 1
        existing.updated_date = datetime.utcnow()
        db.commit()
        db.refresh(existing)
        return existing

    # Create new shopping list item
    shopping_item = ShoppingListDB(
        name=inventory_item.name,
        brand=inventory_item.brand,
        category=inventory_item.category,
        quantity=1,
        notes=f"From inventory: {inventory_item.location}",
        inventory_item_id=inventory_id
    )
    db.add(shopping_item)
    db.commit()
    db.refresh(shopping_item)
    return shopping_item

@app.post("/shopping-list/add-checked-to-inventory")
async def add_checked_to_inventory(db: Session = Depends(get_db)):
    """Move all checked shopping list items to inventory"""
    checked_items = db.query(ShoppingListDB).filter(ShoppingListDB.checked == True).all()

    if not checked_items:
        return {"message": "No checked items to add", "added_count": 0}

    added_count = 0
    for shopping_item in checked_items:
        # Create inventory item
        inventory_item = ItemDB(
            name=shopping_item.name,
            brand=shopping_item.brand,
            category=shopping_item.category,
            quantity=shopping_item.quantity,
            notes=shopping_item.notes,
            manually_added=True,
            location="Basement Pantry"  # Default location
        )
        db.add(inventory_item)
        added_count += 1

    # Delete checked items from shopping list
    db.query(ShoppingListDB).filter(ShoppingListDB.checked == True).delete()

    db.commit()
    return {"message": f"Added {added_count} items to inventory", "added_count": added_count}

@app.post("/shopping-list/suggest-low-stock")
async def suggest_low_stock(db: Session = Depends(get_db)):
    """Add low stock and expiring items to shopping list"""
    # Get items with quantity 0 or 1
    low_stock_items = db.query(ItemDB).filter(ItemDB.quantity <= 1).all()

    # Get expiring items (within 7 days)
    cutoff_date = date.today() + timedelta(days=7)
    expiring_items = db.query(ItemDB).filter(
        ItemDB.expiry_date.isnot(None),
        ItemDB.expiry_date <= cutoff_date
    ).all()

    # Combine and deduplicate
    items_to_add = {item.id: item for item in low_stock_items}
    items_to_add.update({item.id: item for item in expiring_items})

    added_count = 0
    for inventory_item in items_to_add.values():
        # Check if already in shopping list
        existing = db.query(ShoppingListDB).filter(
            ShoppingListDB.inventory_item_id == inventory_item.id,
            ShoppingListDB.checked == False
        ).first()

        if existing:
            continue

        # Add to shopping list
        shopping_item = ShoppingListDB(
            name=inventory_item.name,
            brand=inventory_item.brand,
            category=inventory_item.category,
            quantity=1,
            notes=f"Low stock/expiring: {inventory_item.location}",
            inventory_item_id=inventory_item.id
        )
        db.add(shopping_item)
        added_count += 1

    db.commit()
    return {"message": f"Added {added_count} items to shopping list", "added_count": added_count}

def save_backup(db: Session):
    try:
        os.makedirs(BACKUP_PATH, exist_ok=True)

        csv_content = generate_csv_content(db)

        timestamp = datetime.now().strftime('%Y-%m-%d_%H%M%S')
        filename = f"pantrypal_backup_{timestamp}.csv"
        filepath = os.path.join(BACKUP_PATH, filename)

        with open(filepath, 'w', newline='', encoding='utf-8') as f:
            f.write(csv_content)

        logger.info(f"Backup saved successfully: {filename}")
        cleanup_old_backups()

    except Exception as e:
        logger.error(f"Backup failed: {str(e)}")

def cleanup_old_backups():
    try:
        if not os.path.exists(BACKUP_PATH):
            return

        cutoff_date = datetime.now() - timedelta(days=BACKUP_RETENTION_DAYS)

        for filename in os.listdir(BACKUP_PATH):
            if not filename.startswith("pantrypal_backup_") or not filename.endswith(".csv"):
                continue

            filepath = os.path.join(BACKUP_PATH, filename)
            file_mtime = datetime.fromtimestamp(os.path.getmtime(filepath))

            if file_mtime < cutoff_date:
                os.remove(filepath)
                logger.info(f"Deleted old backup: {filename}")

    except Exception as e:
        logger.error(f"Backup cleanup failed: {str(e)}")

def scheduled_backup():
    db = SessionLocal()
    try:
        save_backup(db)
    finally:
        db.close()


@app.on_event("startup")
async def startup_event():
    Base.metadata.create_all(bind=engine)
    run_migrations()
    db = SessionLocal()
    try:
        seed_categories(db)
        seed_locations(db)
    finally:
        db.close()

    # Seed demo inventory if DEMO_MODE is enabled
    if DEMO_MODE:
        logger.info("DEMO_MODE enabled - checking inventory...")
        db = SessionLocal()
        try:
            seed_demo_inventory(db)
        finally:
            db.close()

    if BACKUP_ENABLED:
        logger.info(f"Backup enabled with schedule: {BACKUP_SCHEDULE}")
        logger.info(f"Backup retention: {BACKUP_RETENTION_DAYS} days")
        logger.info(f"Backup path: {BACKUP_PATH}")

        scheduler = BackgroundScheduler()
        scheduler.add_job(
            scheduled_backup,
            trigger=CronTrigger.from_crontab(BACKUP_SCHEDULE),
            id='backup_job',
            name='Automated CSV Backup',
            replace_existing=True
        )
        scheduler.start()
        logger.info("Backup scheduler started")
    else:
        logger.info("Backup disabled")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)