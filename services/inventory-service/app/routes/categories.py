
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import CategoryDB

router = APIRouter()

@router.get("/categories")
async def get_categories(db: Session = Depends(get_db)):
    cats = db.query(CategoryDB).order_by(CategoryDB.sort_order).all()
    return [{"id": c.id, "name": c.name, "emoji": c.emoji, "sort_order": c.sort_order, "user_defined": c.user_defined} for c in cats]

@router.post("/categories")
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

@router.delete("/categories/{category_id}")
async def delete_category(category_id: int, db: Session = Depends(get_db)):
    cat = db.query(CategoryDB).filter(CategoryDB.id == category_id, CategoryDB.user_defined == True).first()
    if not cat:
        raise HTTPException(status_code=404, detail="User-defined category not found")
    db.delete(cat)
    db.commit()
    return {"message": "Category deleted", "id": category_id}
