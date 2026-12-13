"""homeassistant routes (moved from main.py; no behaviour change)."""
import logging

from fastapi import APIRouter
from fastapi import HTTPException, Depends
import httpx
from ..auth import get_current_auth, require_write_scope
from ..gateway_common import INVENTORY_SERVICE_URL, _INTERNAL_HEADERS

logger = logging.getLogger("app.main")  # the name these routes logged under before the split
router = APIRouter()

# ============================================================================
# HOME ASSISTANT SHOPPING LIST INTEGRATION
# ============================================================================

@router.get("/api/homeassistant/shopping-list")
async def homeassistant_get_shopping_list(auth=Depends(get_current_auth)):
    """Get shopping list in Home Assistant format"""
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.get(f"{INVENTORY_SERVICE_URL}/shopping-list", params={"include_checked": False}, timeout=5.0)
            response.raise_for_status()
            items = response.json()

            # Convert to Home Assistant format
            ha_items = []
            for item in items:
                ha_items.append({
                    "id": str(item["id"]),
                    "name": f"{item['name']}" + (f" ({item['brand']})" if item.get('brand') else ""),
                    "complete": item["checked"]
                })

            return ha_items
    except httpx.HTTPError as e:
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")

@router.post("/api/homeassistant/shopping-list/item")
async def homeassistant_add_shopping_list_item(item: dict, auth=Depends(require_write_scope)):
    """Add item to shopping list in Home Assistant format"""
    try:
        # Convert from Home Assistant format to PantryPal format
        pantrypal_item = {
            "name": item.get("name", "Unknown Item"),
            "brand": None,
            "category": "Uncategorized",
            "quantity": 1,
            "notes": "Added from Home Assistant",
            "checked": False
        }

        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.post(f"{INVENTORY_SERVICE_URL}/shopping-list", json=pantrypal_item, timeout=5.0)
            response.raise_for_status()
            result = response.json()

            # Convert response to Home Assistant format
            return {
                "id": str(result["id"]),
                "name": result["name"],
                "complete": result["checked"]
            }
    except httpx.HTTPError as e:
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")

@router.post("/api/homeassistant/shopping-list/item/{item_id}")
async def homeassistant_update_shopping_list_item(item_id: str, item: dict, auth=Depends(require_write_scope)):
    """Update shopping list item in Home Assistant format"""
    try:
        # Convert from Home Assistant format
        update_data = {}
        if "name" in item:
            update_data["name"] = item["name"]
        if "complete" in item:
            update_data["checked"] = item["complete"]

        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.put(f"{INVENTORY_SERVICE_URL}/shopping-list/{item_id}", json=update_data, timeout=5.0)
            response.raise_for_status()
            result = response.json()

            # Convert response to Home Assistant format
            return {
                "id": str(result["id"]),
                "name": result["name"],
                "complete": result["checked"]
            }
    except httpx.HTTPError as e:
        if e.response.status_code == 404:
            raise HTTPException(status_code=404, detail="Shopping list item not found")
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")

@router.delete("/api/homeassistant/shopping-list/item/{item_id}")
async def homeassistant_delete_shopping_list_item(item_id: str, auth=Depends(require_write_scope)):
    """Delete shopping list item in Home Assistant format"""
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.delete(f"{INVENTORY_SERVICE_URL}/shopping-list/{item_id}", timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        if e.response.status_code == 404:
            raise HTTPException(status_code=404, detail="Shopping list item not found")
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")

@router.post("/api/homeassistant/shopping-list/clear-items")
async def homeassistant_clear_shopping_list(auth=Depends(require_write_scope)):
    """Clear all completed items from shopping list (Home Assistant format)"""
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.delete(f"{INVENTORY_SERVICE_URL}/shopping-list/clear-checked", timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")
