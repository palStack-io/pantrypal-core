"""items routes (moved from main.py; no behaviour change)."""
import logging

from fastapi import APIRouter
from fastapi import HTTPException, Depends, Response, Request
from typing import Optional
import httpx
from pydantic import BaseModel
from ..auth import get_current_auth, require_write_scope
from ..gateway_common import INVENTORY_SERVICE_URL, LOOKUP_SERVICE_URL, _INTERNAL_HEADERS

logger = logging.getLogger("app.main")  # the name these routes logged under before the split
router = APIRouter()

# ============================================================================
# REQUEST MODELS
# ============================================================================

class AddItemRequest(BaseModel):
    barcode: str
    location: str = "Basement Pantry"
    quantity: int = 1
    expiry_date: Optional[str] = None

class ManualAddRequest(BaseModel):
    name: str
    barcode: Optional[str] = None
    brand: Optional[str] = None
    category: str = "Uncategorized"
    location: str = "Basement Pantry"
    quantity: int = 1
    expiry_date: Optional[str] = None
    notes: Optional[str] = None

class UpdateItemRequest(BaseModel):
    name: Optional[str] = None
    brand: Optional[str] = None
    category: Optional[str] = None
    location: Optional[str] = None
    quantity: Optional[int] = None
    expiry_date: Optional[str] = None
    notes: Optional[str] = None

class CreateLocationRequest(BaseModel):
    name: str
    emoji: Optional[str] = "📍"

class CreateCategoryRequest(BaseModel):
    name: str
    emoji: Optional[str] = "📦"

# ============================================================================
# PROTECTED ENDPOINTS (Require authentication based on AUTH_MODE)
# ============================================================================

@router.get("/api/lookup/{barcode}")
async def lookup_barcode(barcode: str, request: Request, auth = Depends(get_current_auth)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.get(f"{LOOKUP_SERVICE_URL}/lookup/{barcode}", timeout=10.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        logger.error("Lookup service error: %s", e)
        raise HTTPException(status_code=500, detail="Lookup service unavailable")

@router.post("/api/items")
async def add_item(request: AddItemRequest, auth = Depends(require_write_scope)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            lookup_response = await client.get(f"{LOOKUP_SERVICE_URL}/lookup/{request.barcode}", timeout=10.0)
            
            if lookup_response.status_code == 200:
                product_info = lookup_response.json()
            else:
                product_info = {
                    "barcode": request.barcode,
                    "name": f"Unknown Product ({request.barcode})",
                    "brand": None,
                    "image_url": None,
                    "category": "Uncategorized",
                    "found": False
                }
            
            inventory_data = {
                "barcode": request.barcode,
                "name": product_info.get("name", request.barcode),
                "brand": product_info.get("brand"),
                "image_url": product_info.get("image_url"),
                "category": product_info.get("category", "Uncategorized"),
                "location": request.location,
                "quantity": request.quantity,
                "expiry_date": request.expiry_date,
                "manually_added": False
            }
            
            inventory_response = await client.post(f"{INVENTORY_SERVICE_URL}/items", json=inventory_data, timeout=5.0)
            inventory_response.raise_for_status()
            
            result = inventory_response.json()
            result["product_info"] = product_info
            return result
    except httpx.HTTPError as e:
        logger.error("Service error: %s", e)
        raise HTTPException(status_code=500, detail="Service unavailable")

@router.post("/api/items/manual")
async def add_item_manual(request: ManualAddRequest, auth = Depends(require_write_scope)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            inventory_data = {
                "barcode": request.barcode,
                "name": request.name,
                "brand": request.brand,
                "image_url": None,
                "category": request.category,
                "location": request.location,
                "quantity": request.quantity,
                "expiry_date": request.expiry_date,
                "notes": request.notes,
                "manually_added": True
            }
            response = await client.post(f"{INVENTORY_SERVICE_URL}/items", json=inventory_data, timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")

@router.get("/api/items")
async def get_items(location: Optional[str] = None, category: Optional[str] = None, expiry: Optional[str] = None,
                    search: Optional[str] = None, sort: Optional[str] = None, limit: Optional[int] = None,
                    offset: int = 0, auth = Depends(get_current_auth)):
    """Proxy the item list, forwarding every filter so they apply to the whole pantry."""
    try:
        params = {}
        if location:
            params["location"] = location
        if category:
            params["category"] = category
        if expiry:
            params["expiry"] = expiry
        if sort:
            params["sort"] = sort
        if search:
            params["search"] = search
        if limit is not None:
            params["limit"] = limit
            params["offset"] = offset
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.get(f"{INVENTORY_SERVICE_URL}/items", params=params, timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")

@router.get("/api/items/{item_id}")
async def get_item(item_id: int, auth = Depends(get_current_auth)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.get(f"{INVENTORY_SERVICE_URL}/items/{item_id}", timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        if e.response.status_code == 404:
            raise HTTPException(status_code=404, detail="Item not found")
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")

@router.put("/api/items/{item_id}")
async def update_item(item_id: int, request: UpdateItemRequest, auth = Depends(require_write_scope)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.put(f"{INVENTORY_SERVICE_URL}/items/{item_id}", json=request.dict(exclude_unset=True), timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        if e.response.status_code == 404:
            raise HTTPException(status_code=404, detail="Item not found")
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")

@router.get("/api/export/csv")
async def export_csv(auth = Depends(get_current_auth)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.get(f"{INVENTORY_SERVICE_URL}/export/csv", timeout=30.0)
            response.raise_for_status()
            return Response(
                content=response.content,
                media_type="text/csv",
                headers={"Content-Disposition": response.headers.get("Content-Disposition", "attachment; filename=pantrypal_export.csv")}
            )
    except httpx.HTTPError as e:
        logger.error("Export failed: %s", e)
        raise HTTPException(status_code=500, detail="Export failed")

@router.delete("/api/items/{item_id}")
async def delete_item(item_id: int, auth = Depends(require_write_scope)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.delete(f"{INVENTORY_SERVICE_URL}/items/{item_id}", timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        if e.response.status_code == 404:
            raise HTTPException(status_code=404, detail="Item not found")
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")

@router.get("/api/locations")
async def get_locations(auth = Depends(get_current_auth)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.get(f"{INVENTORY_SERVICE_URL}/locations", timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")

@router.post("/api/locations")
async def create_location(request: CreateLocationRequest, auth = Depends(require_write_scope)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.post(f"{INVENTORY_SERVICE_URL}/locations", json=request.dict(), timeout=5.0)
            if response.status_code == 409:
                raise HTTPException(status_code=409, detail="Location already exists")
            response.raise_for_status()
            return response.json()
    except HTTPException:
        raise
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")

@router.delete("/api/locations/{location_name}")
async def delete_location(location_name: str, auth = Depends(require_write_scope)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.delete(f"{INVENTORY_SERVICE_URL}/locations/{location_name}", timeout=5.0)
            if response.status_code == 404:
                raise HTTPException(status_code=404, detail="Location not found")
            response.raise_for_status()
            return response.json()
    except HTTPException:
        raise
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")

@router.get("/api/categories")
async def get_categories(auth = Depends(get_current_auth)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.get(f"{INVENTORY_SERVICE_URL}/categories", timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")

@router.post("/api/categories")
async def create_category(request: CreateCategoryRequest, auth = Depends(require_write_scope)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.post(f"{INVENTORY_SERVICE_URL}/categories", json=request.dict(), timeout=5.0)
            if response.status_code == 409:
                raise HTTPException(status_code=409, detail="Category already exists")
            response.raise_for_status()
            return response.json()
    except HTTPException:
        raise
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")

@router.delete("/api/categories/{category_id}")
async def delete_category(category_id: int, auth = Depends(require_write_scope)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.delete(f"{INVENTORY_SERVICE_URL}/categories/{category_id}", timeout=5.0)
            if response.status_code == 404:
                raise HTTPException(status_code=404, detail="Category not found")
            response.raise_for_status()
            return response.json()
    except HTTPException:
        raise
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")
