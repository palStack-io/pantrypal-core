"""
POST /api/inventory/scan-receipt/confirm: save a reviewed list (a typed list, a barcode run) to the pantry.

action="add" bulk-creates new items; action="merge" adds the quantity to an item already there. Lines with a price
record what was paid. Confirm only: Core reads no receipts and calls no AI. The path is hosted pantryPal's, because the
phone app's typed list and barcode run call it.

Ported from pantrypal_premium 6d1214c: services/api-gateway/app/routes/inventory.py (the confirm route), for one
household, without the receipt dictionary and the shared pool.
"""
import logging
from typing import List, Literal, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator

from ..auth import require_write_scope
from ..gateway_common import INVENTORY_SERVICE_URL, _INTERNAL_HEADERS

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/inventory", tags=["inventory"])


class ConfirmItem(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    brand: Optional[str] = None
    category: str = "Uncategorized"
    quantity: int = Field(default=1, ge=1, le=1000)
    unit: Optional[str] = None
    package_quantity: Optional[float] = None
    package_unit: Optional[str] = None
    expiry_date: Optional[str] = None      # ISO date "YYYY-MM-DD"
    location: Optional[str] = None
    action: Literal["add", "merge"]
    merge_target_id: Optional[int] = None
    line_total_cents: Optional[int] = Field(default=None, ge=1, le=10_000_000)
    price_quantity: Optional[int] = Field(default=None, ge=1, le=1000)
    price_source: Optional[Literal["receipt", "typed"]] = None
    date_source: Optional[Literal["estimate", "typed", "printed"]] = None
    date_kind: Optional[Literal["best_before", "use_by"]] = None
    foodkeeper_id: Optional[int] = None
    barcode: Optional[str] = Field(default=None, max_length=64)

    @field_validator("expiry_date", mode="before")
    @classmethod
    def _blank_date_is_none(cls, v):
        return None if isinstance(v, str) and not v.strip() else v


class ConfirmRequest(BaseModel):
    items: List[ConfirmItem] = Field(max_length=200)
    store_name: Optional[str] = Field(default=None, max_length=80)


def _bulk_item(item: ConfirmItem) -> dict:
    """One reviewed line as an inventory item. A kept "about" date stays an estimate (with its FoodKeeper match);
    a date the person set or changed is typed. No date, no source."""
    has_date = bool(item.expiry_date)
    source = item.date_source if has_date else None
    return {
        "name": item.name, "brand": item.brand, "category": item.category, "quantity": item.quantity,
        "unit": item.unit, "package_quantity": item.package_quantity, "package_unit": item.package_unit,
        "expiry_date": item.expiry_date, "location": item.location or "Pantry", "manually_added": True,
        "barcode": item.barcode, "date_kind": item.date_kind, "date_source": source,
        "foodkeeper_id": item.foodkeeper_id if source == "estimate" else None,
    }


def _price_rows(items: list, item_ids: list, store: Optional[str]) -> list[dict]:
    """What to record after a confirm: one row per priced line, against the item it became."""
    rows = []
    for item, item_id in zip(items, item_ids):
        if item_id and item.line_total_cents:
            rows.append({"item_id": item_id, "name": item.name, "barcode": item.barcode, "store": store,
                         "source": item.price_source or "typed",
                         "line_total_cents": item.line_total_cents, "quantity": item.price_quantity or 1})
    return rows


@router.post("/scan-receipt/confirm")
async def confirm_list(body: ConfirmRequest, auth = Depends(require_write_scope)):
    """Returns {"added": int, "merged": int, "item_ids": [str]}."""
    to_add = [i for i in body.items if i.action == "add"]
    to_merge = [i for i in body.items if i.action == "merge" and i.merge_target_id]
    added_ids: list = []
    merged_ids: list = []
    merged = 0
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS, timeout=10.0) as client:
            if to_add:
                resp = await client.post(f"{INVENTORY_SERVICE_URL}/items/bulk", json={"items": [_bulk_item(i) for i in to_add]})
                resp.raise_for_status()
                added_ids = [c.get("id") for c in resp.json()]
            for item in to_merge:
                got = await client.get(f"{INVENTORY_SERVICE_URL}/items/{item.merge_target_id}")
                if got.status_code != 200:
                    merged_ids.append(None)
                    continue
                existing = got.json()
                update = {"quantity": (existing.get("quantity") or 0) + item.quantity}
                # Topping up never pushes a date later: the sooner of the two dates stays, so nothing looks fresher
                # than the oldest of it. A new date that wins brings its own kind and source.
                old_date = existing.get("expiry_date")
                if item.expiry_date and (not old_date or item.expiry_date < old_date):
                    update["expiry_date"] = item.expiry_date
                    update["date_source"] = "typed" if item.date_source == "estimate" else (item.date_source or "typed")
                    if item.date_kind:
                        update["date_kind"] = item.date_kind
                for field in ("unit", "package_quantity", "package_unit"):
                    if getattr(item, field) is not None:
                        update[field] = getattr(item, field)
                put = await client.put(f"{INVENTORY_SERVICE_URL}/items/{item.merge_target_id}", json=update)
                if put.status_code == 200:
                    merged += 1
                    merged_ids.append(item.merge_target_id)
                else:
                    merged_ids.append(None)
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")

    # What each priced line cost. Best effort: the items are already in, so a failure here never fails the confirm.
    rows = _price_rows(to_add, added_ids, body.store_name) + _price_rows(to_merge, merged_ids, body.store_name)
    if rows:
        try:
            uid = auth.get("id") if auth else None
            async with httpx.AsyncClient(headers=_INTERNAL_HEADERS, timeout=5.0) as client:
                await client.post(f"{INVENTORY_SERVICE_URL}/prices", json={"prices": rows, "user_id": str(uid) if uid else None})
        except httpx.HTTPError as e:
            logger.warning("list prices not recorded: %s", e)

    item_ids = [str(i) for i in added_ids + merged_ids if i]
    return {"added": len(added_ids), "merged": merged, "item_ids": item_ids}
