"""
Image API Routes
Handles serving images from local file storage

Shared Household Model:
- Recipe images are shared (anyone can view/upload for shared recipes)
- Custom user images remain per-user
"""
from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Request, UploadFile, File, Response
from sqlalchemy.orm import Session
from typing import Optional
import os

MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(10 * 1024 * 1024)))  # 10 MB default

_VALID_IMAGE_SIGNATURES = (
    b'\xff\xd8\xff',       # JPEG
    b'\x89PNG\r\n\x1a\n',  # PNG
    b'GIF87a',             # GIF
    b'GIF89a',             # GIF
)

def _validate_image(data: bytes) -> None:
    if any(data.startswith(sig) for sig in _VALID_IMAGE_SIGNATURES):
        return
    # WebP: RIFF????WEBP
    if len(data) >= 12 and data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        return
    raise HTTPException(status_code=400, detail="File does not appear to be a valid image")

from ..database import get_db
from ..models import ProductImage, UserImage, RecipeImage, Recipe, User
from ..local_storage_service import get_local_storage_service, LocalStorageService
from ..auth import get_current_auth, get_current_user, require_write_scope

router = APIRouter(prefix="/api/images", tags=["images"])


# Product and recipe pictures are shared household data and are served without sign-in (the phone app's image
# component cannot send a session). Anything in the users bucket belongs to one account: it needs a real account (a
# session, or an API key with an owner) and is served only to the account whose id starts the object path. Any other
# bucket name is refused.
PUBLIC_BUCKETS = ("products", "recipes")
PRIVATE_BUCKETS = ("users",)


async def get_image_owner_id(
    request: Request,
    x_api_key: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None, alias="session_token"),
    authorization: Optional[str] = Header(None),
) -> str:
    """The real account a private photo belongs to: a session's own account, or the account that made the API key.

    A caller with no account behind it (a key made before keys had owners, a trusted-network caller in smart mode,
    or AUTH_MODE=none) gets 401. It never falls back to one shared folder.
    """
    auth = await get_current_auth(request, x_api_key, session_token, authorization)
    if auth.get("type") == "session" and auth.get("id"):
        return str(auth["id"])
    if auth.get("type") == "api_key" and auth.get("user_id"):
        return str(auth["user_id"])
    raise HTTPException(status_code=401, detail="Sign in to see your own photos")


@router.get("/file/{bucket_name}/{object_path:path}")
async def get_local_file_image(
    request: Request,
    bucket_name: str,
    object_path: str,
    x_api_key: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None, alias="session_token"),
    authorization: Optional[str] = Header(None),
    storage: LocalStorageService = Depends(get_local_storage_service),
    db: Session = Depends(get_db),
):
    """Serve an image from local file storage."""
    if bucket_name in PUBLIC_BUCKETS:
        cache = 'public, max-age=3600'
    elif bucket_name in PRIVATE_BUCKETS:
        owner_id = await get_image_owner_id(request, x_api_key, session_token, authorization)
        if not storage.is_owned_by(bucket_name, object_path, owner_id):
            raise HTTPException(status_code=404, detail="Image not found")
        cache = 'private, max-age=3600'
    else:
        raise HTTPException(status_code=404, detail="Image not found")

    try:
        data = storage.get_object_bytes(bucket_name=bucket_name, object_name=object_path)
    except Exception:
        raise HTTPException(status_code=404, detail="Image not found")

    return Response(
        content=data,
        media_type='image/webp',
        headers={'Cache-Control': cache},
    )


@router.get("/product/{barcode}")
async def get_product_image(
    barcode: str,
    storage: LocalStorageService = Depends(get_local_storage_service),
    db: Session = Depends(get_db)
):
    """
    Get product image by barcode
    Public endpoint (no auth required)
    """
    # Find image record
    product_image = db.query(ProductImage).filter(
        ProductImage.barcode == barcode
    ).first()

    if not product_image:
        raise HTTPException(status_code=404, detail="Product image not found")

    # Get local image URL
    url = storage.get_presigned_url(
        bucket_name=product_image.bucket_name,
        object_name=product_image.object_name,
        expires_seconds=3600  # 1 hour
    )

    if not url:
        raise HTTPException(status_code=500, detail="Failed to generate image URL")

    # Update access tracking
    product_image.last_accessed = db.func.now()
    product_image.access_count += 1
    db.commit()

    return {"image_url": url}


@router.get("/custom/{item_id}")
async def get_custom_image(
    item_id: str,
    owner_id: str = Depends(get_image_owner_id),
    storage: LocalStorageService = Depends(get_local_storage_service),
    db: Session = Depends(get_db)
):
    """
    Get user's custom item image
    Requires authentication - per-user images
    """
    # Find image record
    user_image = db.query(UserImage).filter(
        UserImage.item_id == item_id,
        UserImage.user_id == owner_id
    ).first()

    if not user_image:
        raise HTTPException(status_code=404, detail="Custom image not found")

    # Get local image URL
    url = storage.get_presigned_url(
        bucket_name=user_image.bucket_name,
        object_name=user_image.object_name,
        expires_seconds=3600
    )

    if not url:
        raise HTTPException(status_code=500, detail="Failed to generate image URL")

    return {"image_url": url}


@router.get("/recipe/{recipe_id}/view")
async def view_recipe_image(
    recipe_id: str,
    storage: LocalStorageService = Depends(get_local_storage_service),
    db: Session = Depends(get_db)
):
    """
    Serve recipe image bytes proxied through the API gateway.
    Public endpoint — recipe images are household-shared data, and the mobile
    Image component cannot attach auth headers, so bytes are proxied here.
    """
    recipe_image = db.query(RecipeImage).filter(
        RecipeImage.recipe_id == recipe_id
    ).first()

    if not recipe_image:
        raise HTTPException(status_code=404, detail="Recipe image not found")

    try:
        data = storage.get_object_bytes(
            bucket_name=recipe_image.bucket_name,
            object_name=recipe_image.object_name,
        )
    except Exception:
        raise HTTPException(status_code=404, detail="Image not found in storage")

    return Response(
        content=data,
        media_type=recipe_image.mime_type or 'image/webp',
        headers={'Cache-Control': 'public, max-age=3600'},
    )


@router.get("/recipe/{recipe_id}")
async def get_recipe_image(
    recipe_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Get recipe image URL — returns the proxy /view path, not a raw presigned URL.
    """
    recipe_image = db.query(RecipeImage).filter(
        RecipeImage.recipe_id == recipe_id
    ).first()

    if not recipe_image:
        raise HTTPException(status_code=404, detail="Recipe image not found")

    return {"image_url": f"/api/images/recipe/{recipe_id}/view"}


@router.post("/upload/custom")
async def upload_custom_image(
    item_id: str,
    file: UploadFile = File(...),
    _write=Depends(require_write_scope),
    owner_id: str = Depends(get_image_owner_id),
    storage: LocalStorageService = Depends(get_local_storage_service),
    db: Session = Depends(get_db)
):
    """
    Upload custom image for an inventory item
    Requires authentication - per-user images
    """
    # Validate file type (content-type header check — quick, not authoritative)
    if not (file.content_type or '').startswith('image/'):
        raise HTTPException(status_code=400, detail="File must be an image")

    # Read up to limit + 1 byte to detect oversized files without loading everything
    image_data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(image_data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"File too large (max {MAX_UPLOAD_BYTES // (1024 * 1024)} MB)")

    # Validate actual file bytes (magic number check)
    _validate_image(image_data)

    # Upload to local storage
    try:
        object_name = storage.upload_custom_image(
            user_id=owner_id,
            item_id=item_id,
            image_data=image_data
        )
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid item id")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to upload image: {e}")

    # Check if image record exists
    existing_image = db.query(UserImage).filter(
        UserImage.user_id == owner_id,
        UserImage.item_id == item_id
    ).first()

    if existing_image:
        # Update existing record
        existing_image.object_name = object_name
        existing_image.uploaded_at = db.func.now()
    else:
        # Create new record
        user_image = UserImage(
            user_id=owner_id,
            item_id=item_id,
            bucket_name=storage.bucket_users,
            object_name=object_name,
            mime_type='image/webp'
        )
        db.add(user_image)

    db.commit()

    return {
        "success": True,
        "message": "Image uploaded successfully",
        "image_url": f"/api/images/custom/{item_id}"
    }


@router.post("/upload/recipe")
async def upload_recipe_image(
    recipe_id: str,
    file: UploadFile = File(...),
    _write=Depends(require_write_scope),
    current_user: User = Depends(get_current_user),
    storage: LocalStorageService = Depends(get_local_storage_service),
    db: Session = Depends(get_db)
):
    """
    Upload custom image for a shared recipe
    Requires authentication - any user can upload for shared recipes
    """
    # Verify recipe exists
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")

    # Validate file type (content-type header check — quick, not authoritative)
    if not (file.content_type or '').startswith('image/'):
        raise HTTPException(status_code=400, detail="File must be an image")

    # Read up to limit + 1 byte to detect oversized files without loading everything
    image_data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(image_data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"File too large (max {MAX_UPLOAD_BYTES // (1024 * 1024)} MB)")

    # Validate actual file bytes (magic number check)
    _validate_image(image_data)

    # Upload to local storage (use "shared" as user_id for shared recipes)
    try:
        object_name = storage.upload_recipe_image(
            user_id="shared",
            recipe_id=recipe_id,
            image_data=image_data
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to upload image: {e}")

    # Check if image record exists (no user_id filter - shared recipes)
    existing_image = db.query(RecipeImage).filter(
        RecipeImage.recipe_id == recipe_id
    ).first()

    if existing_image:
        # Update existing record
        existing_image.object_name = object_name
        existing_image.downloaded_at = db.func.now()
        existing_image.source = 'upload'
    else:
        # Create new record (no user_id - shared with recipe)
        recipe_image = RecipeImage(
            recipe_id=recipe_id,
            bucket_name=storage.bucket_recipes,
            object_name=object_name,
            source='upload',
            mime_type='image/webp'
        )
        db.add(recipe_image)

    # Update recipe's image_url
    recipe.image_url = f"/api/images/recipe/{recipe_id}"
    db.commit()

    return {
        "success": True,
        "message": "Recipe image uploaded successfully",
        "image_url": f"/api/images/recipe/{recipe_id}"
    }


@router.delete("/custom/{item_id}")
async def delete_custom_image(
    item_id: str,
    _write=Depends(require_write_scope),
    owner_id: str = Depends(get_image_owner_id),
    storage: LocalStorageService = Depends(get_local_storage_service),
    db: Session = Depends(get_db)
):
    """
    Delete user's custom item image
    Requires authentication - per-user images
    """
    # Find image record
    user_image = db.query(UserImage).filter(
        UserImage.item_id == item_id,
        UserImage.user_id == owner_id
    ).first()

    if not user_image:
        raise HTTPException(status_code=404, detail="Custom image not found")

    # Delete from local storage
    deleted = storage.delete_object(
        bucket_name=user_image.bucket_name,
        object_name=user_image.object_name
    )

    if not deleted:
        raise HTTPException(status_code=500, detail="Failed to delete image from storage")

    # Delete database record
    db.delete(user_image)
    db.commit()

    return {"success": True, "message": "Image deleted successfully"}


@router.delete("/recipe/{recipe_id}")
async def delete_recipe_image(
    recipe_id: str,
    _write=Depends(require_write_scope),
    current_user: User = Depends(get_current_user),
    storage: LocalStorageService = Depends(get_local_storage_service),
    db: Session = Depends(get_db)
):
    """
    Delete recipe image
    Requires authentication - any user can delete shared recipe images
    """
    # Find image record (no user_id filter - shared recipes)
    recipe_image = db.query(RecipeImage).filter(
        RecipeImage.recipe_id == recipe_id
    ).first()

    if not recipe_image:
        raise HTTPException(status_code=404, detail="Recipe image not found")

    # Delete from local storage
    deleted = storage.delete_object(
        bucket_name=recipe_image.bucket_name,
        object_name=recipe_image.object_name
    )

    if not deleted:
        raise HTTPException(status_code=500, detail="Failed to delete image from storage")

    # Delete database record
    db.delete(recipe_image)

    # Update recipe to remove image_url reference
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if recipe:
        recipe.image_url = None

    db.commit()

    return {"success": True, "message": "Recipe image deleted successfully"}


# ---------------------------------------------------------------------------
# The household's own photo of an inventory item. Belongs to the item, so everyone signed in sees it. Stored as
# household/items/<item>.webp in local storage (users bucket), served only through these routes.
# Ported from pantrypal_premium 6d1214c: services/api-gateway/app/routes/images.py, on Core's local storage.
# ---------------------------------------------------------------------------

import logging  # noqa: E402
import time  # noqa: E402

import httpx  # noqa: E402

from ..gateway_common import INVENTORY_SERVICE_URL, _INTERNAL_HEADERS  # noqa: E402

logger = logging.getLogger(__name__)

_ITEM_PHOTO_OWNER = "household"


def item_photo_key(item_id: int) -> str:
    return f"{_ITEM_PHOTO_OWNER}/items/{int(item_id)}.webp"


async def _inventory_item(item_id: int) -> dict:
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            r = await client.get(f"{INVENTORY_SERVICE_URL}/items/{int(item_id)}", timeout=5.0)
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        raise HTTPException(status_code=500, detail="Inventory service unavailable")
    if r.status_code == 404:
        raise HTTPException(status_code=404, detail="Item not found")
    if r.status_code >= 400:
        raise HTTPException(status_code=500, detail="Inventory service unavailable")
    return r.json()


async def _set_photo(item_id: int, url) -> Optional[dict]:
    """Point the item at its photo (or at none). None when the inventory service did not take it."""
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS) as client:
            r = await client.put(f"{INVENTORY_SERVICE_URL}/items/{int(item_id)}/photo", json={"image_url": url}, timeout=5.0)
    except httpx.HTTPError as e:
        logger.error("Inventory service error: %s", e)
        return None
    return r.json() if r.status_code == 200 else None


def remove_item_photo_file(storage: LocalStorageService, item_id: int) -> None:
    """Delete the stored photo file of an item, if any (on photo removal and when the item itself is deleted)."""
    try:
        storage.delete_object(bucket_name=storage.bucket_users, object_name=item_photo_key(item_id))
    except Exception:
        pass


@router.post("/item/{item_id}")
async def upload_item_photo(
    item_id: int,
    file: UploadFile = File(...),
    auth=Depends(require_write_scope),
    storage: LocalStorageService = Depends(get_local_storage_service),
):
    """Add or replace the household's photo of an item."""
    if not (file.content_type or "").startswith("image/"):
        raise HTTPException(status_code=400, detail="File must be an image")
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"File too large (max {MAX_UPLOAD_BYTES // (1024 * 1024)} MB)")
    _validate_image(data)
    await _inventory_item(item_id)
    try:
        storage._write_object(storage.bucket_users, item_photo_key(item_id), storage._process_image(data, max_size=1024))
    except Exception as e:
        logger.error("Item photo not stored: %s", e)
        raise HTTPException(status_code=500, detail="Failed to store the photo")
    # Milliseconds, so two uploads in one second still get different addresses (the photo is cached for a year).
    updated = await _set_photo(item_id, f"/api/images/item/{int(item_id)}?v={time.time_ns() // 1_000_000}")
    if updated is None:
        remove_item_photo_file(storage, item_id)       # keep the disk and the item in step
        raise HTTPException(status_code=500, detail="Inventory service unavailable")
    return updated


@router.get("/item/{item_id}")
async def get_item_photo(item_id: int, auth=Depends(get_current_auth),
                         storage: LocalStorageService = Depends(get_local_storage_service)):
    item = await _inventory_item(item_id)
    if not item.get("image_url"):
        raise HTTPException(status_code=404, detail="No photo")
    try:
        data = storage.get_object_bytes(storage.bucket_users, item_photo_key(item_id))
    except Exception:
        data = None
    if not data:
        raise HTTPException(status_code=404, detail="No photo")
    return Response(content=data, media_type="image/webp", headers={"Cache-Control": "private, max-age=31536000"})


@router.delete("/item/{item_id}")
async def delete_item_photo(item_id: int, auth=Depends(require_write_scope),
                            storage: LocalStorageService = Depends(get_local_storage_service)):
    await _inventory_item(item_id)
    updated = await _set_photo(item_id, None)
    if updated is None:
        raise HTTPException(status_code=500, detail="Inventory service unavailable")
    remove_item_photo_file(storage, item_id)
    return updated
