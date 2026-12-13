"""shopping routes (moved from main.py). Store, aisle and offline-add fields pass through to the inventory service."""
import logging

from fastapi import APIRouter, Request
from fastapi import HTTPException, Depends
import httpx
from ..auth import get_current_auth, require_write_scope
from ..gateway_common import INVENTORY_SERVICE_URL, _INTERNAL_HEADERS

logger = logging.getLogger("app.main")  # the name these routes logged under before the split
router = APIRouter()


def _pass_refusal(e: httpx.HTTPError) -> None:
    """A store or aisle the inventory service refused (422, e.g. unknown_aisle) reaches the client as it was said."""
    if isinstance(e, httpx.HTTPStatusError) and e.response.status_code == 422:
        try:
            body = e.response.json()
            detail = body.get("detail") if isinstance(body, dict) else None
        except ValueError:
            detail = None
        raise HTTPException(status_code=422, detail=detail or "Request refused")

# ============================================================================
# SHOPPING LIST ENDPOINTS
# ============================================================================

@router.get("/api/shopping-list")
async def get_shopping_list(include_checked: bool = False, auth = Depends(get_current_auth)):
    """Get shopping list items"""
    try:
        params = {"include_checked": include_checked}
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.get(f"{INVENTORY_SERVICE_URL}/shopping-list", params=params, timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")

@router.post("/api/shopping-list")
async def create_shopping_list_item(item: dict, auth = Depends(require_write_scope)):
    """Add item to shopping list"""
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.post(f"{INVENTORY_SERVICE_URL}/shopping-list", json=item, timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        _pass_refusal(e)
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")

# Declared before the /{item_id} routes: FastAPI matches in order, and "clear-checked" is not an int.
@router.delete("/api/shopping-list/clear-checked")
async def clear_checked_shopping_items(auth = Depends(require_write_scope)):
    """Clear all checked items from shopping list"""
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.delete(f"{INVENTORY_SERVICE_URL}/shopping-list/clear-checked", timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")


@router.get("/api/shopping-list/{item_id}")
async def get_shopping_list_item(item_id: int, auth = Depends(get_current_auth)):
    """Get specific shopping list item"""
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.get(f"{INVENTORY_SERVICE_URL}/shopping-list/{item_id}", timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        if isinstance(e, httpx.HTTPStatusError) and e.response.status_code == 404:
            raise HTTPException(status_code=404, detail="Shopping list item not found")
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")

@router.put("/api/shopping-list/{item_id}")
async def update_shopping_list_item(item_id: int, item_update: dict, auth = Depends(require_write_scope)):
    """Update shopping list item"""
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.put(f"{INVENTORY_SERVICE_URL}/shopping-list/{item_id}", json=item_update, timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        _pass_refusal(e)
        if isinstance(e, httpx.HTTPStatusError) and e.response.status_code == 404:
            raise HTTPException(status_code=404, detail="Shopping list item not found")
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")

@router.delete("/api/shopping-list/{item_id}")
async def delete_shopping_list_item(item_id: int, auth = Depends(require_write_scope)):
    """Delete shopping list item"""
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.delete(f"{INVENTORY_SERVICE_URL}/shopping-list/{item_id}", timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        if isinstance(e, httpx.HTTPStatusError) and e.response.status_code == 404:
            raise HTTPException(status_code=404, detail="Shopping list item not found")
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")

@router.post("/api/shopping-list/from-inventory/{inventory_id}")
async def add_from_inventory_to_shopping_list(inventory_id: int, auth = Depends(require_write_scope)):
    """Add inventory item to shopping list"""
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.post(f"{INVENTORY_SERVICE_URL}/shopping-list/from-inventory/{inventory_id}", timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        if isinstance(e, httpx.HTTPStatusError) and e.response.status_code == 404:
            raise HTTPException(status_code=404, detail="Inventory item not found")
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")

@router.post("/api/shopping-list/add-checked-to-inventory")
async def add_checked_to_inventory(request: Request, auth = Depends(require_write_scope)):
    """Move checked shopping list items to inventory. An optional {"location": "..."} body says where they land
    (the inventory service falls back to "Pantry")."""
    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.post(f"{INVENTORY_SERVICE_URL}/shopping-list/add-checked-to-inventory",
                                         json={"location": body.get("location")} if body.get("location") else {}, timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")

@router.post("/api/shopping-list/suggest-low-stock")
async def suggest_low_stock(auth = Depends(get_current_auth)):
    """Add low stock items to shopping list"""
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.post(f"{INVENTORY_SERVICE_URL}/shopping-list/suggest-low-stock", timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        logger.error("Shopping list service error: %s", e)
        raise HTTPException(status_code=500, detail="Shopping list service unavailable")

