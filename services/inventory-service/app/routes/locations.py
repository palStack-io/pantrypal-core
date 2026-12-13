
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import ItemDB, LocationDB

router = APIRouter()

@router.get("/locations")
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

@router.post("/locations")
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

@router.delete("/locations/{location_name}")
async def delete_location(location_name: str, db: Session = Depends(get_db)):
    loc = db.query(LocationDB).filter(LocationDB.name == location_name).first()
    if not loc:
        raise HTTPException(status_code=404, detail="Location not found")
    db.delete(loc)
    db.commit()
    return {"message": "Location deleted", "name": location_name}
