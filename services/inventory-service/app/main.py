import logging
import os

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app import db as db_module
from app.categorize import CATEGORIES_SEED, auto_categorize
from app.csv_export import escape_csv_field, generate_csv_content
from app.db import SessionLocal, engine, get_db, run_migrations
from app.models import Base, CategoryDB, ItemDB, LocationDB, ShoppingListDB
from app.routes import categories, checkin, items, locations, misc, prices, shopping, shopping_stores, tips
from app.scheduler import start_backup_scheduler
from app.seed import DEMO_INVENTORY_ITEMS, DEMO_MODE, LOCATIONS_SEED, seed_categories, seed_demo_inventory, seed_locations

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

# Route order inside each router is kept; no two routers share a path.
app.include_router(misc.router)
app.include_router(items.router)
app.include_router(locations.router)
app.include_router(categories.router)
app.include_router(shopping.router)
app.include_router(shopping_stores.router)
app.include_router(prices.router)
app.include_router(checkin.router)
app.include_router(tips.router)


@app.on_event("startup")
async def startup_event():
    # Read the engine and session factory from app.db at call time, so there is one place to swap them.
    Base.metadata.create_all(bind=db_module.engine)
    run_migrations()
    db = db_module.SessionLocal()
    try:
        seed_categories(db)
        seed_locations(db)
    finally:
        db.close()

    # Seed demo inventory if DEMO_MODE is enabled
    if DEMO_MODE:
        logger.info("DEMO_MODE enabled - checking inventory...")
        db = db_module.SessionLocal()
        try:
            seed_demo_inventory(db)
        finally:
            db.close()

    start_backup_scheduler()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)


# Re-exported so `from app.main import ...` (tests, scripts) keeps working after the split.
__all__ = [
    "app", "engine", "SessionLocal", "get_db", "run_migrations",
    "Base", "ItemDB", "ShoppingListDB", "CategoryDB", "LocationDB",
    "CATEGORIES_SEED", "auto_categorize", "escape_csv_field", "generate_csv_content",
    "DEMO_INVENTORY_ITEMS", "DEMO_MODE", "LOCATIONS_SEED", "seed_categories", "seed_demo_inventory", "seed_locations",
]
