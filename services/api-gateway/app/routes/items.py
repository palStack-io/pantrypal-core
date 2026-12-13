"""items routes (moved from main.py; no behaviour change)."""
import logging

from fastapi import APIRouter
from fastapi import HTTPException, Depends, Query, Response, Request
from typing import List, Literal, Optional
import httpx
from pydantic import BaseModel, Field, field_validator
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
    unit: Optional[str] = None
    package_quantity: Optional[float] = None
    package_unit: Optional[str] = None
    expiry_date: Optional[str] = None
    date_kind: Optional[Literal["best_before", "use_by"]] = None
    # Only clients that label an estimate "about" ask for one; older apps send nothing and their barcode adds keep no date.
    accept_estimate: bool = False
    # a date the app offered as "about" and the person chose (otherwise a sent date is the printed one)
    date_source: Optional[Literal["printed", "estimate", "typed"]] = None
    foodkeeper_id: Optional[int] = None


    @field_validator("expiry_date", mode="before")
    @classmethod
    def _blank_date_is_none(cls, v):
        # The forms send "" for "no date"; the inventory service wants null.
        return None if isinstance(v, str) and not v.strip() else v

class ManualAddRequest(BaseModel):
    name: str
    barcode: Optional[str] = None
    brand: Optional[str] = None
    category: str = "Uncategorized"
    location: str = "Basement Pantry"
    quantity: int = 1
    unit: Optional[str] = None
    package_quantity: Optional[float] = None
    package_unit: Optional[str] = None
    expiry_date: Optional[str] = None
    notes: Optional[str] = None
    # what kind of date, and where it came from (an "about" estimate the app showed)
    date_kind: Optional[Literal["best_before", "use_by"]] = None
    date_source: Optional[Literal["printed", "estimate", "typed"]] = None
    foodkeeper_id: Optional[int] = None


    @field_validator("expiry_date", mode="before")
    @classmethod
    def _blank_date_is_none(cls, v):
        # The forms send "" for "no date"; the inventory service wants null.
        return None if isinstance(v, str) and not v.strip() else v

class UpdateItemRequest(BaseModel):
    name: Optional[str] = None
    brand: Optional[str] = None
    category: Optional[str] = None
    location: Optional[str] = None
    quantity: Optional[int] = None
    unit: Optional[str] = None
    package_quantity: Optional[float] = None
    package_unit: Optional[str] = None
    expiry_date: Optional[str] = None
    notes: Optional[str] = None
    date_kind: Optional[Literal["best_before", "use_by"]] = None
    # a hand edit is typed or printed; an "about" date can only come from the server's own estimate
    date_source: Optional[Literal["printed", "typed"]] = None


    @field_validator("expiry_date", mode="before")
    @classmethod
    def _blank_date_is_none(cls, v):
        # The forms send "" for "no date"; the inventory service wants null.
        return None if isinstance(v, str) and not v.strip() else v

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
                "unit": request.unit,
                "package_quantity": request.package_quantity,
                "package_unit": request.package_unit,
                "expiry_date": request.expiry_date,
                "date_kind": request.date_kind,
                "date_source": (request.date_source or "printed") if request.expiry_date else None,
                "foodkeeper_id": request.foodkeeper_id if request.date_source == "estimate" and request.expiry_date else None,
                "manually_added": False
            }
            # A barcode add with no printed date gets USDA FoodKeeper's "about" date when the client asks and the name
            # and category clearly match. It comes back as `date_estimate` so the app says "about"; when unsure, no date.
            estimate = None
            if request.accept_estimate and not request.expiry_date and product_info.get("found", True):
                try:
                    er = await client.get(f"{INVENTORY_SERVICE_URL}/items/date-estimate",
                                          params={"name": inventory_data["name"], "category": inventory_data["category"] or "",
                                                  "location": request.location or ""}, timeout=3.0)
                    estimate = er.json().get("estimate") if er.status_code == 200 else None
                except (httpx.HTTPError, ValueError):
                    estimate = None
                if estimate and estimate.get("expiry_date"):
                    inventory_data.update(expiry_date=estimate["expiry_date"], date_source="estimate",
                                          foodkeeper_id=estimate["product"]["id"])

            inventory_response = await client.post(f"{INVENTORY_SERVICE_URL}/items", json=inventory_data, timeout=5.0)
            inventory_response.raise_for_status()

            result = inventory_response.json()
            result["product_info"] = product_info
            result["date_estimate"] = estimate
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
                "unit": request.unit,
                "package_quantity": request.package_quantity,
                "package_unit": request.package_unit,
                "expiry_date": request.expiry_date,
                "notes": request.notes,
                "date_kind": request.date_kind,
                "date_source": (request.date_source or "typed") if request.expiry_date else None,
                "foodkeeper_id": request.foodkeeper_id if request.date_source == "estimate" and request.expiry_date else None,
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

# ── Dates, estimates and prices (catch-up Task 4) ──────────────────────────────────────────────────────────────────
# Ported from pantrypal_premium 6d1214c: services/api-gateway/app/routes/items.py, for one household (no pantry id,
# no shared pool).

class EstimateLineIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    category: Optional[str] = None
    location: Optional[str] = None
    barcode: Optional[str] = Field(default=None, max_length=64)
    date_kind: Optional[Literal["best_before", "use_by"]] = None


class EstimateLinesIn(BaseModel):
    lines: List[EstimateLineIn] = Field(max_length=100)


@router.post("/api/items/estimates")
async def estimate_shop(body: EstimateLinesIn, auth = Depends(get_current_auth)):
    """The "about" price and date for each line of a typed list or a barcode run. Best effort: no estimate, no failure."""
    async with httpx.AsyncClient(headers=_INTERNAL_HEADERS, timeout=8.0) as client:
        try:
            r = await client.post(f"{INVENTORY_SERVICE_URL}/items/estimates",
                                  json={"lines": [ln.model_dump() for ln in body.lines]})
            r.raise_for_status()
            return r.json()
        except httpx.HTTPError as e:
            logger.warning("estimates unavailable: %s", type(e).__name__)
            return {"lines": [{"price": None, "date": None} for _ in body.lines]}


@router.get("/api/items/date-estimate")
async def get_date_estimate(name: str, category: Optional[str] = None, location: Optional[str] = None,
                            auth = Depends(get_current_auth)):
    """USDA FoodKeeper's "about" date for an item being added, or null when unsure. Never fails an add."""
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            r = await client.get(f"{INVENTORY_SERVICE_URL}/items/date-estimate",
                                 params={"name": name, "category": category or "", "location": location or ""}, timeout=3.0)
        return {"estimate": r.json().get("estimate") if r.status_code == 200 else None}
    except (httpx.HTTPError, ValueError):
        return {"estimate": None}


@router.get("/api/prices/last")
async def get_last_price(item_id: Optional[int] = None, name: Optional[str] = None, barcode: Optional[str] = None,
                         auth = Depends(get_current_auth)):
    """The last price for an item (by id, then barcode, then name), or {"price": null}."""
    params = {k: v for k, v in (("item_id", item_id), ("name", name), ("barcode", barcode)) if v}
    async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
        try:
            r = await client.get(f"{INVENTORY_SERVICE_URL}/prices/last", params=params, timeout=5.0)
        except httpx.HTTPError:
            return {"price": None}
    return r.json() if r.status_code == 200 else {"price": None}


@router.get("/api/prices/by-store")
async def get_prices_by_store(name: str = Query("", max_length=200), auth = Depends(get_current_auth)):
    """What the household last paid for a thing at each store (the shopping list's Where to get). [] on any failure."""
    if not name.strip():
        return {"stores": []}
    async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
        try:
            r = await client.get(f"{INVENTORY_SERVICE_URL}/prices/by-store", params={"name": name}, timeout=5.0)
        except httpx.HTTPError:
            return {"stores": []}
    try:
        return r.json() if r.status_code == 200 else {"stores": []}
    except ValueError:
        return {"stores": []}


class TypedPrice(BaseModel):
    unit_price_cents: int = Field(ge=1, le=1_000_000)
    quantity: int = Field(default=1, ge=1, le=1000)
    store: Optional[str] = Field(default=None, max_length=80)


@router.post("/api/items/{item_id}/price", status_code=201)
async def add_typed_price(item_id: int, body: TypedPrice, auth = Depends(require_write_scope)):
    """A price the person typed for this item."""
    async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
        try:
            item = await client.get(f"{INVENTORY_SERVICE_URL}/items/{item_id}", timeout=5.0)
            if item.status_code == 404:
                raise HTTPException(status_code=404, detail="Item not found")
            item.raise_for_status()
            it = item.json()
            uid = auth.get("id") if auth else None
            r = await client.post(f"{INVENTORY_SERVICE_URL}/prices", json={
                "prices": [{"item_id": item_id, "name": it.get("name") or "", "barcode": it.get("barcode"),
                            "store": body.store, "quantity": body.quantity,
                            "unit_price_cents": body.unit_price_cents, "source": "typed"}],
                "user_id": str(uid) if uid is not None else None}, timeout=5.0)
            r.raise_for_status()
        except httpx.HTTPError as e:
            logger.error("Inventory service error: %s", e)
            raise HTTPException(status_code=500, detail="Inventory service unavailable")
    return r.json()


async def _date_change(item_id: int, action: str) -> dict:
    """Proxy "Opened it", "Moved to the freezer" and their undo. 409 carries the reason code for the app."""
    async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
        try:
            response = await client.post(f"{INVENTORY_SERVICE_URL}/items/{item_id}/{action}", timeout=5.0)
        except httpx.HTTPError as e:
            logger.error("Inventory service error: %s", e)
            raise HTTPException(status_code=500, detail="Inventory service unavailable")
    if response.status_code == 404:
        raise HTTPException(status_code=404, detail="Item not found")
    if response.status_code == 409:
        raise HTTPException(status_code=409, detail=response.json().get("detail", "refused"))
    if response.status_code >= 400:
        raise HTTPException(status_code=500, detail="Inventory service unavailable")
    return response.json()


@router.post("/api/items/{item_id}/opened")
async def item_opened(item_id: int, auth = Depends(require_write_scope)):
    return await _date_change(item_id, "opened")


@router.post("/api/items/{item_id}/frozen")
async def item_frozen(item_id: int, auth = Depends(require_write_scope)):
    return await _date_change(item_id, "frozen")


@router.post("/api/items/{item_id}/undo-date")
async def item_undo_date(item_id: int, auth = Depends(require_write_scope)):
    return await _date_change(item_id, "undo-date")


@router.get("/api/items/picture-key")
async def get_picture_key(name: str, foodkeeper_id: Optional[int] = None, auth = Depends(get_current_auth)):
    """The pantry picture an item with this name would get, for the add form's preview, or null. Best effort."""
    try:
        params = {"name": name[:200], **({"foodkeeper_id": foodkeeper_id} if foodkeeper_id is not None else {})}
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            r = await client.get(f"{INVENTORY_SERVICE_URL}/items/picture-key", params=params, timeout=3.0)
        return {"picture_key": r.json().get("picture_key") if r.status_code == 200 else None}
    except (httpx.HTTPError, ValueError):
        return {"picture_key": None}


class PictureReportRequest(BaseModel):
    reason: Literal["not_this_item", "looks_off"]


async def _picture_call(method: str, item_id: int, body: Optional[dict] = None) -> dict:
    async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
        try:
            r = await client.request(method, f"{INVENTORY_SERVICE_URL}/items/{item_id}/picture-report", json=body, timeout=5.0)
        except httpx.HTTPError as e:
            logger.error("Inventory service error: %s", e)
            raise HTTPException(status_code=500, detail="Inventory service unavailable")
    if r.status_code == 404:
        raise HTTPException(status_code=404, detail="Item not found")
    if r.status_code >= 400:
        raise HTTPException(status_code=500, detail="Inventory service unavailable")
    return r.json()


@router.post("/api/items/{item_id}/picture-report")
async def report_picture(item_id: int, body: PictureReportRequest, auth = Depends(require_write_scope)):
    """'Wrong picture': this item shows its category icon from now on; the report stays in this server's database."""
    return await _picture_call("POST", item_id, body.model_dump())


@router.delete("/api/items/{item_id}/picture-report")
async def unhide_picture(item_id: int, auth = Depends(require_write_scope)):
    return await _picture_call("DELETE", item_id)


@router.get("/api/items/{item_id}")
async def get_item(item_id: int, auth = Depends(get_current_auth)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.get(f"{INVENTORY_SERVICE_URL}/items/{item_id}", timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        if getattr(getattr(e, "response", None), "status_code", None) == 404:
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
        if getattr(getattr(e, "response", None), "status_code", None) == 404:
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
        # The item's own photo goes with it (no orphaned file in local storage).
        try:
            from .images import remove_item_photo_file
            from ..local_storage_service import get_local_storage_service
            remove_item_photo_file(get_local_storage_service(), item_id)
        except Exception as e:      # the item is gone either way; a leftover file is only logged
            logger.warning("Item photo file not removed: %s", e)
        return response.json()
    except httpx.HTTPError as e:
        if getattr(getattr(e, "response", None), "status_code", None) == 404:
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
