"""The check-in ("used it, or tossed it?"): the items past their date, one card at a time, and the week's totals.

Answers stay in this server's database; the week is household totals only (nobody's own count). Ported from
pantrypal_premium 6d1214c: the check-in routes of services/api-gateway/app/routes/items.py.
"""
import logging
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from ..auth import get_current_auth, require_write_scope
from ..gateway_common import INVENTORY_SERVICE_URL, _INTERNAL_HEADERS

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["checkin"])


class CheckinAnswer(BaseModel):
    outcome: str                      # used | tossed | some | kept | skipped
    new_expiry: Optional[str] = None  # with "kept": the item's new date


class CookedUse(BaseModel):
    quantity: int = Field(default=1, ge=1, le=1000)


@router.get("/checkin")
async def get_checkin(auth = Depends(get_current_auth)):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.get(f"{INVENTORY_SERVICE_URL}/checkin", timeout=5.0)
            response.raise_for_status()
            return response.json()
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=503, detail="Inventory service unavailable")


@router.get("/checkin/week")
async def get_checkin_week(start: Optional[str] = None, auth = Depends(get_current_auth)):
    """The household's "used in time" week: wins first, lost to waste second, counts only."""
    params = {"start": start} if start else None
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            response = await client.get(f"{INVENTORY_SERVICE_URL}/checkin/week", params=params, timeout=5.0)
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=503, detail="Inventory service unavailable")
    if response.status_code == 422:
        raise HTTPException(status_code=422, detail="start must be a date (YYYY-MM-DD)")
    if response.status_code >= 400:
        raise HTTPException(status_code=503, detail="Inventory service unavailable")
    week = response.json()
    week.pop("by_person", None)
    # Core has no per-person switch for the weekly card; the browser can hide it on its own.
    return {**week, "people": [], "enabled": True}


async def _post(path: str, body: dict):
    async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
        try:
            response = await client.post(f"{INVENTORY_SERVICE_URL}{path}", json=body, timeout=5.0)
        except httpx.HTTPError as e:
            logger.error("Inventory service error: %s", e)
            raise HTTPException(status_code=503, detail="Inventory service unavailable")
    if response.status_code == 409:
        # a use-by date is never "still good": the app shows why
        try:
            body = response.json()
            detail = body.get("detail", "refused") if isinstance(body, dict) else "refused"
        except ValueError:
            detail = "refused"
        raise HTTPException(status_code=409, detail=detail)
    if response.status_code in (400, 404, 422):
        raise HTTPException(status_code=400 if response.status_code == 422 else response.status_code, detail="Could not save that answer")
    if response.status_code >= 400:
        raise HTTPException(status_code=503, detail="Inventory service unavailable")
    return response.json()


@router.post("/checkin/{item_id}")
async def answer_checkin(item_id: int, request: CheckinAnswer, auth = Depends(require_write_scope)):
    uid = auth.get("id") if auth else None
    return await _post(f"/checkin/{item_id}", {**request.model_dump(exclude_none=True), "user_id": str(uid) if uid else None})


@router.post("/checkin/cooked/{item_id}")
async def cooked_with(item_id: int, request: CookedUse, auth = Depends(require_write_scope)):
    """Cooking took some of this item: take it out and count it as used in time."""
    uid = auth.get("id") if auth else None
    return await _post(f"/checkin/cooked/{item_id}", {"quantity": request.quantity, "user_id": str(uid) if uid else None})
