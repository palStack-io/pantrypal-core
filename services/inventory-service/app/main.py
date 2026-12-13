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
from app.csv_export import escape_csv_field, generate_csv_content
from app.scheduler import BACKUP_ENABLED, BACKUP_SCHEDULE, BACKUP_RETENTION_DAYS, BACKUP_PATH, save_backup, cleanup_old_backups, scheduled_backup, start_backup_scheduler
from app.routes import categories, items, locations, misc, shopping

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

    start_backup_scheduler()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)