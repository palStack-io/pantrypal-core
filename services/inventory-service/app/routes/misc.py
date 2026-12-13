import io
from datetime import datetime, date

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from fastapi.responses import StreamingResponse

from app.csv_export import generate_csv_content
from app.db import get_db
from app.models import ItemDB

router = APIRouter()

@router.get("/health")
async def health_check():
    return {"status": "healthy", "service": "inventory-service", "timestamp": datetime.utcnow().isoformat()}

@router.get("/stats")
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

@router.get("/export/csv")
async def export_csv(db: Session = Depends(get_db)):
    csv_content = generate_csv_content(db)

    filename = f"pantrypal_export_{datetime.now().strftime('%Y-%m-%d_%H%M%S')}.csv"

    return StreamingResponse(
        io.StringIO(csv_content),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )
