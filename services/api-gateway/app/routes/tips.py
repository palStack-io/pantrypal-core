"""Keep it longer: storage tips, a thin read-only proxy to the inventory service's /tips.

A 404 from inventory (no such item) is passed through; anything else that fails is a 503, and clients simply show no
tips. Ported from pantrypal_premium 6d1214c: services/api-gateway/app/routes/tips.py (one household).
"""
import logging
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

from ..auth import get_current_auth
from ..gateway_common import INVENTORY_SERVICE_URL, _INTERNAL_HEADERS

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/tips", tags=["tips"])


async def _get(path: str, params: Optional[dict] = None):
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            r = await client.get(f"{INVENTORY_SERVICE_URL}/tips{path}", params=params, timeout=5.0)
    except httpx.HTTPError as e:
        logger.error("Tips service error: %s", e)
        raise HTTPException(status_code=503, detail="Tips unavailable")
    if r.status_code in (404, 422):
        raise HTTPException(status_code=r.status_code, detail="Item not found" if r.status_code == 404 else "Bad request")
    if r.status_code >= 400:
        logger.error("Tips service answered %s", r.status_code)
        raise HTTPException(status_code=503, detail="Tips unavailable")
    return r.json()


@router.get("")
async def list_tips(auth=Depends(get_current_auth)):
    return await _get("")


@router.get("/items/{item_id}")
async def item_tips(item_id: int, auth=Depends(get_current_auth)):
    return await _get(f"/items/{item_id}")


@router.get("/quick")
async def quick_tips(ids: str = Query("", max_length=1200), auth=Depends(get_current_auth)):
    return await _get("/quick", {"ids": ids})


@router.get("/mine")
async def my_tips(limit: int = Query(3, ge=1, le=6), auth=Depends(get_current_auth)):
    return await _get("/mine", {"limit": limit})
