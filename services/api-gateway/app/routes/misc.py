"""misc routes (moved from main.py; no behaviour change)."""
import logging

from fastapi import APIRouter
from fastapi import HTTPException, Depends
from datetime import datetime
import asyncio
import httpx
from ..auth import get_current_auth
from ..gateway_common import AUTH_MODE, INVENTORY_SERVICE_URL, LOOKUP_SERVICE_URL, _INTERNAL_HEADERS

logger = logging.getLogger("app.main")  # the name these routes logged under before the split
router = APIRouter()

# ============================================================================
# PUBLIC ENDPOINTS (No authentication required)
# ============================================================================

@router.get("/")
async def root():
    return {
        "service": "PantryPal API Gateway",
        "version": "2.0.0",
        "status": "healthy",
        "auth_mode": AUTH_MODE
    }

@router.get("/health")
async def health_check():
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            inventory_health = await client.get(f"{INVENTORY_SERVICE_URL}/health", timeout=2.0)
            lookup_health = await client.get(f"{LOOKUP_SERVICE_URL}/health", timeout=2.0)
        return {
            "status": "healthy",
            "auth_mode": AUTH_MODE,
            "services": {
                "inventory": inventory_health.json(),
                "lookup": lookup_health.json()
            }
        }
    except Exception as e:
        logger.warning("Health check degraded: %s", e)
        return {"status": "degraded", "error": "One or more internal services unavailable"}
    
@router.get("/api/stats")
async def get_stats(auth = Depends(get_current_auth)):
    """Aggregate inventory statistics for the mobile server stats screen"""
    return await _inventory_stats()


@router.get("/api/items/stats")
async def get_item_stats(auth = Depends(get_current_auth)):
    """Pantry-wide counts and facets in hosted pantryPal's ItemStats shape (the side nav and top bar read it).

    Same figures as /api/stats. Declared in this router, which is included before the items router, so the
    /api/items/{item_id} route (an int) never swallows it.
    """
    s = await _inventory_stats()
    return {
        "total": s["total_items"],
        "expiring_soon": s["expiring_soon"],
        "expired": s["expired"],
        "fresh": s["fresh"],
        "no_date": s["no_date"],
        "total_quantity": s["total_quantity"],
        "manually_added": s["manually_added_count"],
        "locations": s["locations"],
        "categories": s["categories"],
    }


async def _inventory_stats() -> dict:
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            items_resp, locations_resp, categories_resp = await asyncio.gather(
                client.get(f"{INVENTORY_SERVICE_URL}/items", timeout=10.0),
                client.get(f"{INVENTORY_SERVICE_URL}/locations", timeout=5.0),
                client.get(f"{INVENTORY_SERVICE_URL}/categories", timeout=5.0),
            )
            items_resp.raise_for_status()
            items = items_resp.json()

            today = datetime.now().date()
            expiring_soon = 0
            expired = 0
            no_date = 0
            total_quantity = 0
            manually_added = 0
            # Facet counts, so the sidebar can render "Fridge 12" without
            # holding every item. It used to derive these client-side from
            # useItems(), which is paginated at 50 -- a 96-item pantry showed
            # "50" and listed only the locations that happened to land on the
            # first page. These are computed over the full set.
            location_counts: dict[str, int] = {}
            category_counts: dict[str, int] = {}
            for item in items:
                total_quantity += item.get("quantity") or 0   # an old row can have no quantity
                if item.get("manually_added"):
                    manually_added += 1

                # Only SET values. These lists drive the sidebar's filter
                # rows, and `GET /items?location=` has no is-null option, so
                # an "Uncategorized" row would be a control that filters to
                # nothing. Counting them would be honest; offering them as a
                # filter would not.
                if item.get("location"):
                    location_counts[item["location"]] = location_counts.get(item["location"], 0) + 1
                if item.get("category"):
                    category_counts[item["category"]] = category_counts.get(item["category"], 0) + 1

                if item.get("expiry_date"):
                    try:
                        days_left = (datetime.fromisoformat(item["expiry_date"]).date() - today).days
                        # The three buckets are exclusive and, with no_date,
                        # exhaustive -- they have to sum to total_items or the
                        # Insights donut misreports.
                        if days_left < 0:
                            expired += 1
                        elif days_left <= 7:
                            expiring_soon += 1
                    except (ValueError, TypeError):
                        no_date += 1
                else:
                    no_date += 1

            dated = len(items) - no_date
            fresh = dated - expiring_soon - expired

            locations_count = len(locations_resp.json()) if locations_resp.is_success else 0
            categories_count = len(categories_resp.json()) if categories_resp.is_success else 0

            def _facet(counts: dict[str, int]) -> list[dict]:
                return [
                    {"name": name, "count": count}
                    for name, count in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
                ]

            # Every pre-existing key is kept as-is: the mobile server-stats
            # screen reads this endpoint too, so the new fields are additive.
            return {
                "total_items": len(items),
                "total_quantity": total_quantity,
                "expiring_soon": expiring_soon,
                "expired": expired,
                "fresh": fresh,
                "no_date": no_date,
                "locations_count": locations_count,
                "categories_count": categories_count,
                "manually_added_count": manually_added,
                "locations": _facet(location_counts),
                "categories": _facet(category_counts),
            }
    except httpx.HTTPError as e:
        logger.error("Stats service error: %s", e)
        raise HTTPException(status_code=500, detail="Could not load statistics")


@router.get("/api/stats/expiring")
async def get_expiring_items(days: int = 7, auth = Depends(get_current_auth)):
    """Get items expiring within specified days"""
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.get(f"{INVENTORY_SERVICE_URL}/items", timeout=5.0)
            response.raise_for_status()
            items = response.json()
            
            items_with_expiry = [item for item in items if item.get('expiry_date')]
            today = datetime.now().date()
            
            expired = []
            critical = []  
            warning = []   
            upcoming = []  
            
            for item in items_with_expiry:
                try:
                    expiry_date = datetime.fromisoformat(item['expiry_date']).date()
                    days_until = (expiry_date - today).days
                    
                    item_info = {
                        'id': item['id'],
                        'name': item['name'],
                        'brand': item.get('brand'),
                        'location': item['location'],
                        'category': item.get('category', 'Uncategorized'),
                        'quantity': item['quantity'],
                        'expiry_date': item['expiry_date'],
                        'days_until_expiry': days_until
                    }
                    
                    if days_until < 0:
                        expired.append(item_info)
                    elif days_until <= 3:
                        critical.append(item_info)
                    elif days_until <= 7:
                        warning.append(item_info)
                    elif days_until <= days:
                        upcoming.append(item_info)
                        
                except (ValueError, TypeError):
                    continue
            
            expired.sort(key=lambda x: x['days_until_expiry'])
            critical.sort(key=lambda x: x['days_until_expiry'])
            warning.sort(key=lambda x: x['days_until_expiry'])
            upcoming.sort(key=lambda x: x['days_until_expiry'])
            
            return {
                'summary': {
                    'expired': len(expired),
                    'critical': len(critical),
                    'warning': len(warning),
                    'upcoming': len(upcoming),
                    'total_expiring': len(expired) + len(critical) + len(warning)
                },
                'items': {
                    'expired': expired,
                    'critical': critical,
                    'warning': warning,
                    'upcoming': upcoming
                },
                'generated_at': datetime.now().isoformat()
            }
            
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")

# ============================================================================
# CATEGORY OVERRIDES
# ============================================================================

@router.get("/api/category-overrides")
async def get_category_overrides(auth = Depends(get_current_auth)):
    """Get all category overrides for the current user"""
    from ..database import SessionLocal
    from ..models import CategoryOverride
    user_id = auth.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        db = SessionLocal()
        try:
            rows = db.query(CategoryOverride).filter_by(user_id=user_id).all()
            return {row.key: row.category for row in rows}
        finally:
            db.close()
    except Exception as e:
        logger.error("Failed to get category overrides: %s", e)
        raise HTTPException(status_code=500, detail="Failed to get category overrides")

@router.post("/api/category-overrides")
async def save_category_overrides(overrides: dict, auth = Depends(get_current_auth)):
    """Upsert category overrides for the current user"""
    from ..database import SessionLocal
    from ..models import CategoryOverride
    user_id = auth.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Not authenticated")
    if not overrides:
        return {"status": "ok", "upserted": 0}
    try:
        db = SessionLocal()
        try:
            for key, category in overrides.items():
                if not isinstance(key, str) or not isinstance(category, str):
                    continue
                if not key or not category or category == "Uncategorized":
                    continue
                row = db.query(CategoryOverride).filter_by(user_id=user_id, key=key).first()
                if row:
                    row.category = category
                else:
                    db.add(CategoryOverride(user_id=user_id, key=key, category=category))
            db.commit()
            return {"status": "ok", "upserted": len(overrides)}
        finally:
            db.close()
    except Exception as e:
        logger.error("Failed to save category overrides: %s", e)
        raise HTTPException(status_code=500, detail="Failed to save category overrides")


# What the clients may show on this server, with hosted's keys (pantrypal_premium build_features_payload) so one phone
# app reads both editions. Core has no AI, no quota and no community library.
CORE_FEATURES = {
    "ai_recipes": False,
    "quota_mode": "blocked",
    "ai_generations_remaining": 0,
    "quota_limit": 0,
    "quota_contact": None,
    "recipe_management": False,  # turns True when recipes by hand arrive (catch-up Task 7)
    "url_import": False,  # turns True with import from a link (catch-up Task 9)
    "url_import_ai": False,
    "community_share": False,
}


@router.get("/api/features")
async def get_features(auth = Depends(get_current_auth)):
    """Feature flags for the clients (web and phone)."""
    return dict(CORE_FEATURES)
