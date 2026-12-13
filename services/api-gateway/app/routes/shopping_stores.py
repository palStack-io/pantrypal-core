"""Stores and aisles for the shopping list (ported from pantrypal_premium 6d1214c): a thin proxy to inventory-service /shopping-stores.

Its own prefix, so nothing here can be caught by the shopping list's `/{item_id}` routes. Errors the inventory service
answers with (404, 409, 422 and their `detail`) are passed through unchanged; anything else is a 503.
"""
import logging
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException

from ..auth import get_current_auth, require_write_scope
from ..gateway_common import INVENTORY_SERVICE_URL, _INTERNAL_HEADERS

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/shopping-stores", tags=["shopping-list"])


async def _call(method: str, path: str, auth: dict, json: Optional[dict] = None):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            r = await client.request(method, f"{INVENTORY_SERVICE_URL}/shopping-stores{path}", json=json, timeout=5.0)
    except httpx.HTTPError as e:
        logger.error("Shopping stores service error: %s", e)
        raise HTTPException(status_code=503, detail="Shopping list service unavailable")
    if r.status_code in (404, 409, 422):
        try:
            body = r.json()
            detail = body.get("detail") if isinstance(body, dict) else None
        except ValueError:
            detail = None
        raise HTTPException(status_code=r.status_code, detail=detail or "Request refused")
    if r.status_code >= 400:
        logger.error("Shopping stores service answered %s", r.status_code)
        raise HTTPException(status_code=503, detail="Shopping list service unavailable")
    return r.json()


@router.get("")
async def list_stores(auth=Depends(get_current_auth)):
    return await _call("GET", "", auth)


@router.post("")
async def create_store(body: dict, auth=Depends(require_write_scope)):
    return await _call("POST", "", auth, body)


@router.patch("/{store_id}")
async def update_store(store_id: int, body: dict, auth=Depends(require_write_scope)):
    return await _call("PATCH", f"/{store_id}", auth, body)


@router.delete("/{store_id}")
async def delete_store(store_id: int, auth=Depends(require_write_scope)):
    return await _call("DELETE", f"/{store_id}", auth)
