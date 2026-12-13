"""
Recipe API Routes
Handles recipe management, import, search, and matching

Shared Household Model:
- Recipes are shared across all users (any user can view/delete)
- Integration configuration is admin-only (one per provider for the household)
- User preferences (favorites, notes, times_cooked) are per-user
- Recipe matching stores results in UserRecipePreference
"""
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session
from sqlalchemy import desc, asc
from typing import List, Optional
from pydantic import BaseModel, Field, field_validator, model_validator
import uuid as _uuid
from datetime import datetime
import httpx
import logging

logger = logging.getLogger(__name__)

from ..database import get_db
from ..models import User, Recipe, RecipeIntegration, UserRecipePreference
from ..auth import get_current_auth, get_current_user, require_admin
from ..local_storage_service import get_local_storage_service, LocalStorageService
from ..recipe_import_service import get_recipe_import_service, RecipeImportService
from ..recipe_matcher import get_recipe_matcher, RecipeMatcher
from ..mealie_integration import MealieIntegration
from ..tandoor_integration import TandoorIntegration
from ..security import get_security_service


router = APIRouter(prefix="/api/recipes", tags=["recipes"])


# ============================================
# Pydantic Models
# ============================================

class RecipeIntegrationCreate(BaseModel):
    provider: str  # 'mealie' or 'tandoor'
    server_url: str
    api_token: str
    import_images: bool = True
    auto_sync: bool = False


class RecipeIntegrationUpdate(BaseModel):
    server_url: Optional[str] = None
    api_token: Optional[str] = None
    enabled: Optional[bool] = None
    import_images: Optional[bool] = None
    auto_sync: Optional[bool] = None


class RecipeImportRequest(BaseModel):
    limit: int = 500


class RecipeNotesUpdate(BaseModel):
    notes: str


class MatchRecipesRequest(BaseModel):
    expiring_days: int = 7


# ============================================
# Helper Functions
# ============================================

def get_user_preference(db: Session, user_id: str, recipe_id: str) -> Optional[UserRecipePreference]:
    """Get user's preference for a recipe, or None if not exists"""
    return db.query(UserRecipePreference).filter(
        UserRecipePreference.user_id == user_id,
        UserRecipePreference.recipe_id == recipe_id
    ).first()


def get_or_create_user_preference(db: Session, user_id: str, recipe_id: str) -> UserRecipePreference:
    """Get or create user's preference for a recipe"""
    pref = get_user_preference(db, user_id, recipe_id)
    if not pref:
        pref = UserRecipePreference(
            user_id=user_id,
            recipe_id=recipe_id
        )
        db.add(pref)
        db.flush()
    return pref


# ============================================
# Recipe Integration Endpoints (Admin Only for POST/DELETE)
# ============================================

@router.post("/integration")
async def create_recipe_integration(
    integration_data: RecipeIntegrationCreate,
    current_user: User = Depends(require_admin),  # Admin only
    db: Session = Depends(get_db)
):
    """
    Create or update recipe integration (Mealie/Tandoor)
    Admin only - one integration per provider for the household
    """
    # Validate provider
    if integration_data.provider not in ['mealie', 'tandoor']:
        raise HTTPException(status_code=400, detail="Provider must be 'mealie' or 'tandoor'")

    # Test connection first
    try:
        if integration_data.provider == 'mealie':
            integration = MealieIntegration(integration_data.server_url, integration_data.api_token)
            test_result = await integration.test_connection()
        else:  # tandoor
            integration = TandoorIntegration(integration_data.server_url, integration_data.api_token)
            test_result = await integration.test_connection()

        if not test_result.get('success'):
            raise HTTPException(
                status_code=400,
                detail=f"Failed to connect: {test_result.get('error', 'Unknown error')}"
            )

    except HTTPException:
        raise
    except Exception as e:
        logger.warning("Recipe integration connection test failed: %s", e)
        raise HTTPException(status_code=400, detail="Connection test failed — check the URL and token")

    # Encrypt API token
    security = get_security_service()
    encrypted_token = security.encrypt_api_token(integration_data.api_token)

    # Check if integration for this provider already exists
    existing = db.query(RecipeIntegration).filter(
        RecipeIntegration.provider == integration_data.provider
    ).first()

    if existing:
        # Update existing
        existing.server_url = integration_data.server_url
        existing.api_token_encrypted = encrypted_token
        existing.import_images = integration_data.import_images
        existing.auto_sync = integration_data.auto_sync
        existing.enabled = True
        existing.configured_by_user_id = current_user.get("id") if isinstance(current_user, dict) else current_user.id
        db.commit()
        return {"success": True, "message": "Integration updated", "total_recipes": test_result.get('total_recipes', 0)}
    else:
        # Create new
        new_integration = RecipeIntegration(
            provider=integration_data.provider,
            server_url=integration_data.server_url,
            api_token_encrypted=encrypted_token,
            enabled=True,
            import_images=integration_data.import_images,
            auto_sync=integration_data.auto_sync,
            configured_by_user_id=current_user.get("id") if isinstance(current_user, dict) else current_user.id
        )
        db.add(new_integration)
        db.commit()
        return {"success": True, "message": "Integration created", "total_recipes": test_result.get('total_recipes', 0)}


@router.get("/integration")
async def get_recipe_integration(
    current_user: User = Depends(get_current_user),  # Any authenticated user can view
    db: Session = Depends(get_db)
):
    """
    Get current recipe integration settings
    Any authenticated user can view (read-only)
    """
    # Get all enabled integrations (there's one per provider)
    integrations = db.query(RecipeIntegration).filter(
        RecipeIntegration.enabled == True
    ).all()

    if not integrations:
        return {"configured": False, "integrations": []}

    # Return list of integrations (could be mealie and/or tandoor)
    integration_list = []
    for integration in integrations:
        integration_list.append({
            "provider": integration.provider,
            "server_url": integration.server_url,
            "enabled": integration.enabled,
            "import_images": integration.import_images,
            "auto_sync": integration.auto_sync,
            "last_sync": integration.last_sync.isoformat() if integration.last_sync else None,
            "total_recipes_imported": integration.total_recipes_imported
        })

    return {
        "configured": True,
        "integrations": integration_list,
        # For backwards compatibility, also return first integration's data at top level
        "provider": integrations[0].provider if integrations else None,
        "server_url": integrations[0].server_url if integrations else None,
        "enabled": integrations[0].enabled if integrations else False,
        "import_images": integrations[0].import_images if integrations else True,
        "auto_sync": integrations[0].auto_sync if integrations else False,
        "last_sync": integrations[0].last_sync.isoformat() if integrations and integrations[0].last_sync else None,
        "total_recipes_imported": integrations[0].total_recipes_imported if integrations else 0
    }


@router.delete("/integration")
async def delete_recipe_integration(
    provider: Optional[str] = Query(None, description="Provider to delete (mealie/tandoor). If not specified, deletes all."),
    current_user: User = Depends(require_admin),  # Admin only
    db: Session = Depends(get_db)
):
    """
    Delete recipe integration (keeps imported recipes)
    Admin only
    """
    if provider:
        # Delete specific provider
        integration = db.query(RecipeIntegration).filter(
            RecipeIntegration.provider == provider
        ).first()

        if not integration:
            raise HTTPException(status_code=404, detail=f"No {provider} integration configured")

        db.delete(integration)
    else:
        # Delete all integrations
        integrations = db.query(RecipeIntegration).all()
        if not integrations:
            raise HTTPException(status_code=404, detail="No integration configured")

        for integration in integrations:
            db.delete(integration)

    db.commit()
    return {"success": True, "message": "Integration deleted. Imported recipes remain."}


# ============================================
# Recipe Import Endpoints
# ============================================

@router.post("/import")
async def import_recipes(
    import_request: RecipeImportRequest,
    provider: Optional[str] = Query(None, description="Provider to import from (mealie/tandoor)"),
    current_user: User = Depends(get_current_user),  # Any user can import
    db: Session = Depends(get_db),
    storage: LocalStorageService = Depends(get_local_storage_service)
):
    """
    Import recipes from configured integration
    Any user can import - recipes become shared across household
    """
    # Get integration (optionally filtered by provider)
    query = db.query(RecipeIntegration).filter(RecipeIntegration.enabled == True)
    if provider:
        query = query.filter(RecipeIntegration.provider == provider)
    integration = query.first()

    if not integration:
        raise HTTPException(status_code=400, detail="No recipe integration configured")

    # Decrypt API token
    security = get_security_service()
    api_token = security.decrypt_api_token(integration.api_token_encrypted)

    # Import recipes
    import_service = get_recipe_import_service(db, storage)

    stats = await import_service.import_recipes(
        imported_by_user_id=current_user.id,  # Track who imported for audit
        provider=integration.provider,
        server_url=integration.server_url,
        api_token=api_token,
        import_images=integration.import_images,
        limit=import_request.limit
    )

    # Score the new recipes against the pantry now. Without this they showed 0% until
    # the user pressed "Match Pantry". Best effort: the recipes are saved either way.
    if stats.get("imported") or stats.get("updated"):
        try:
            await rematch_user(db, current_user.id)
        except Exception:
            logger.exception("Post-import match failed for user %s", current_user.id)

    failed = stats.get("failed", 0)
    return {
        # False whenever anything failed — this used to say True however many failed.
        "success": failed == 0,
        "message": "Import completed" if failed == 0 else f"{failed} recipe(s) could not be imported",
        **stats
    }


# ============================================
# Recipe Query Endpoints
# ============================================

@router.get("/")
async def get_recipes(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    sort_by: str = Query("match_percentage", regex="^(match_percentage|name|created_at|last_cooked)$"),
    order: str = Query("desc", regex="^(asc|desc)$"),
    favorite_only: bool = Query(False)
):
    """
    Get all shared recipes with pagination and sorting
    User preferences (favorites, match%) are per-user
    """
    # Query all recipes with LEFT JOIN to user preferences
    from sqlalchemy.orm import aliased

    # Build base query
    query = db.query(Recipe, UserRecipePreference).outerjoin(
        UserRecipePreference,
        (Recipe.id == UserRecipePreference.recipe_id) &
        (UserRecipePreference.user_id == current_user.id)
    )

    if favorite_only:
        query = query.filter(UserRecipePreference.favorite == True)

    # Apply sorting
    order_func = desc if order == "desc" else asc
    if sort_by == "match_percentage":
        query = query.order_by(order_func(UserRecipePreference.match_percentage))
    elif sort_by == "name":
        query = query.order_by(order_func(Recipe.name))
    elif sort_by == "created_at":
        query = query.order_by(order_func(Recipe.created_at))
    elif sort_by == "last_cooked":
        query = query.order_by(order_func(UserRecipePreference.last_cooked))

    # Get total count (without pagination)
    total = db.query(Recipe).count()
    if favorite_only:
        total = query.count()

    # Apply pagination
    results = query.offset(offset).limit(limit).all()

    # Convert to dict with user preferences
    recipes = []
    for recipe, user_pref in results:
        recipes.append(recipe.to_dict(user_prefs=user_pref))

    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "recipes": recipes
    }


@router.get("/suggestions")
async def get_recipe_suggestions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    min_match: float = Query(50.0, ge=0, le=100),
    limit: int = Query(20, ge=1, le=100)
):
    """
    Get recipe suggestions based on pantry matches
    """
    matcher = get_recipe_matcher(db)
    results = matcher.get_recipe_suggestions(
        user_id=current_user.id,
        min_match_percentage=min_match,
        prioritize_expiring=True,
        limit=limit
    )

    return {
        "count": len(results),
        "recipes": [recipe.to_dict(user_prefs=pref) for recipe, pref in results]
    }


@router.get("/expiring")
async def get_recipes_using_expiring(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    limit: int = Query(10, ge=1, le=50)
):
    """
    Get recipes that use items expiring soon
    """
    matcher = get_recipe_matcher(db)
    results = matcher.get_recipes_using_expiring(
        user_id=current_user.id,
        limit=limit
    )

    return {
        "count": len(results),
        "recipes": [recipe.to_dict(user_prefs=pref) for recipe, pref in results]
    }


@router.get("/search")
async def search_recipes(
    q: str = Query(..., min_length=1),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    limit: int = Query(20, ge=1, le=100)
):
    """
    Search recipes by name, description, or cuisine
    """
    matcher = get_recipe_matcher(db)
    results = matcher.search_recipes(
        user_id=current_user.id,
        query=q,
        limit=limit
    )

    return {
        "query": q,
        "count": len(results),
        "recipes": [recipe.to_dict(user_prefs=pref) for recipe, pref in results]
    }


@router.get("/favorites")
async def get_favorite_recipes(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Get user's favorite recipes
    """
    matcher = get_recipe_matcher(db)
    results = matcher.get_favorites(user_id=current_user.id)

    return {
        "count": len(results),
        "recipes": [recipe.to_dict(user_prefs=pref) for recipe, pref in results]
    }


@router.get("/{recipe_id}")
async def get_recipe(
    recipe_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Get single recipe by ID (shared recipe, with user's preferences)
    """
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()

    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")

    # Get user's preferences for this recipe
    user_pref = get_user_preference(db, current_user.id, recipe_id)

    return recipe.to_dict(user_prefs=user_pref)


# ============================================
# Recipe Matching Endpoints
# ============================================

@router.post("/match")
async def match_recipes_to_pantry(
    match_request: MatchRecipesRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Calculate match percentages for all recipes based on current pantry
    Results stored in UserRecipePreference for the current user
    """
    try:
        stats = await rematch_user(db, current_user.id, match_request.expiring_days)
    except PantryItemsUnavailable:
        raise HTTPException(status_code=500, detail="Failed to fetch pantry items")

    return {
        "success": True,
        "message": "Recipe matching completed",
        **stats
    }


class PantryItemsUnavailable(Exception):
    """The inventory service could not be reached for the pantry's items."""


async def rematch_user(db: Session, user_id: str, expiring_days: int = 7, pantry_timeout: float = 10.0) -> dict:
    """Recompute this user's match scores for every recipe against the current pantry."""
    import os
    inventory_url = os.getenv("INVENTORY_SERVICE_URL", "http://inventory-service:8001")
    _internal_token = os.getenv("INTERNAL_SERVICE_TOKEN", "")
    _internal_headers = {"X-Internal-Token": _internal_token} if _internal_token else {}

    try:
        async with httpx.AsyncClient(timeout=pantry_timeout) as client:
            response = await client.get(
                f"{inventory_url}/items",
                headers={"X-User-ID": user_id, **_internal_headers}
            )
            response.raise_for_status()
            pantry_items = response.json()
    except Exception as e:
        logger.error("Failed to fetch pantry from inventory service: %s", e)
        raise PantryItemsUnavailable() from e

    matcher = get_recipe_matcher(db)
    return await matcher.calculate_matches(
        user_id=user_id,
        pantry_items=pantry_items,
        expiring_days=expiring_days
    )


async def rematch_quietly(db: Session, user_id: str) -> None:
    """Re-score recipes after a change that moves them: a recipe added or edited, or a cook that took food out.
    Without it a new recipe showed no pantry matches, and a cooked one still said "Have" for what was used, until
    someone found "Match with my pantry again". Best effort: the change itself is already saved."""
    try:
        # A short wait for the pantry: this runs inside a save the person is waiting on, and the save is done.
        await rematch_user(db, user_id, pantry_timeout=3.0)
    except Exception:
        db.rollback()     # a failed flush must not leave the session unusable for the rest of the request
        logger.exception("Re-matching recipes failed for user %s", user_id)


# ============================================
# Recipe Management Endpoints
# ============================================

@router.patch("/{recipe_id}/notes")
async def update_recipe_notes(
    recipe_id: str,
    notes_update: RecipeNotesUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Update user's notes for a recipe (stored in UserRecipePreference)
    """
    # Verify recipe exists
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")

    # Get or create user preference
    pref = get_or_create_user_preference(db, current_user.id, recipe_id)
    pref.notes = notes_update.notes
    db.commit()

    return {"success": True, "message": "Notes updated"}


@router.post("/{recipe_id}/favorite")
async def toggle_favorite(
    recipe_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Toggle favorite status for a recipe (stored in UserRecipePreference)
    """
    # Verify recipe exists
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")

    # Get or create user preference
    pref = get_or_create_user_preference(db, current_user.id, recipe_id)
    pref.favorite = not (pref.favorite or False)
    db.commit()

    return {
        "success": True,
        "favorite": pref.favorite,
        "message": "Added to favorites" if pref.favorite else "Removed from favorites"
    }


@router.post("/{recipe_id}/cooked")
async def mark_cooked(
    recipe_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Mark recipe as cooked (stored in UserRecipePreference)
    """
    from datetime import datetime

    # Verify recipe exists
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")

    # Get or create user preference
    pref = get_or_create_user_preference(db, current_user.id, recipe_id)
    pref.times_cooked = (pref.times_cooked or 0) + 1
    pref.last_cooked = datetime.utcnow()
    db.commit()

    return {
        "success": True,
        "times_cooked": pref.times_cooked,
        "last_cooked": pref.last_cooked.isoformat()
    }


# ============================================
# Import from a link (catch-up Task 9; ported from pantrypal_premium 6d1214c without AI or the social-post path)
# ============================================

URL_IMPORT_RATE_LIMIT = "10/minute;60/day"   # each call fetches a page from the internet


def _per_caller_key(request: Request) -> str:
    """Rate-limit by the account authentication resolved (set by _remember_caller), so sending a different or made-up
    credential does not start a fresh allowance; by address when there is none."""
    from ..gateway_common import get_client_ip
    user_id = getattr(request.state, "pp_caller", None)
    return f"user:{user_id}" if user_id else "ip:" + get_client_ip(request)


async def _remember_caller(request: Request, current_user: User = Depends(get_current_user),
                           auth: dict = Depends(get_current_auth)) -> User:
    # An API key, a trusted network and sign-in-off all act as one shared default user: key those by the API key's
    # own id, or by address, so they do not share one allowance.
    if auth.get("type") == "api_key" and auth.get("id"):
        request.state.pp_caller = f"key-{auth['id']}"
    elif auth.get("type") == "session":
        request.state.pp_caller = current_user.id
    return current_user


class ImportUrlRequest(BaseModel):
    url: str = Field(min_length=1, max_length=2000)


from ..gateway_common import limiter as _limiter  # noqa: E402  (kept beside the one route that uses it)


@router.post("/import-url")
@_limiter.limit(URL_IMPORT_RATE_LIMIT, key_func=_per_caller_key)
async def import_recipe_from_url(request: Request, body: ImportUrlRequest, current_user: User = Depends(_remember_caller)):
    """Read a recipe from a web page and return it as a draft to check; nothing is saved until POST /api/recipes.

    Only public addresses are fetched, for the link and every redirect (services/url_safety.py). A page the parser
    cannot read is a 422 saying to add it by hand: Core never sends a page to an AI service."""
    from ..services.recipe_crawler import UnreadablePage, import_from_url
    from ..services.url_safety import UnsafeURL
    try:
        draft = await import_from_url(body.url.strip())
        return {"draft": draft, "confirmed": False}
    except UnsafeURL:
        raise HTTPException(status_code=422, detail="That link can't be read from here. Use a public web address.")
    except UnreadablePage as e:
        raise HTTPException(status_code=422, detail=str(e))
    except ValueError:
        raise HTTPException(status_code=422, detail="We could not open that page. Check the link and try again.")
    except Exception as e:
        logger.error("URL import error: %s", e)
        raise HTTPException(status_code=500, detail="Failed to import recipe from URL")


# ============================================
# What a recipe still needs (catch-up Task 8; ported from pantrypal_premium 6d1214c without the pantry scope)
# ============================================

def _missing_names(missing) -> List[str]:
    """The names to put on a list: no blanks, each once (case ignored), in the recipe's order."""
    out, seen = [], set()
    for m in missing or []:
        raw = m if isinstance(m, str) else ((m.get("item") or m.get("name") or "") if isinstance(m, dict) else "")
        name = " ".join(str(raw).split())[:200]
        if name and name.lower() not in seen:
            seen.add(name.lower())
            out.append(name)
    return out


async def _pantry_items_for_match() -> list:
    """The pantry's items. An unreachable inventory service is a 503: an empty pantry would call everything missing."""
    from ..gateway_common import INVENTORY_SERVICE_URL, _INTERNAL_HEADERS
    try:
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS, timeout=5.0) as client:
            resp = await client.get(f"{INVENTORY_SERVICE_URL}/items")
            resp.raise_for_status()
            raw = resp.json()
            return raw if isinstance(raw, list) else raw.get("items", [])
    except (httpx.HTTPError, ValueError):
        raise HTTPException(status_code=503, detail="Inventory service unavailable")


@router.get("/{recipe_id}/shopping-gaps")
async def get_shopping_gaps(recipe_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The ingredients the pantry is missing for this recipe: the last match, or a fresh one when there is none."""
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")
    pref = get_user_preference(db, current_user.id, recipe_id)
    missing = (pref.missing_ingredients or []) if pref else []
    if not missing and recipe.ingredients and not (pref and pref.match_percentage is not None):
        result = await get_recipe_matcher(db).match_recipe_async(recipe, current_user.id, await _pantry_items_for_match())
        missing = result.get("missing_ingredients", [])
    return {"recipe_id": recipe_id, "missing_ingredients": missing}


@router.post("/{recipe_id}/add-to-shopping-list")
async def add_gaps_to_shopping_list(recipe_id: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Put what this recipe still needs on the shopping list, noting which recipe it is for."""
    from ..gateway_common import INVENTORY_SERVICE_URL, _INTERNAL_HEADERS
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")
    gaps = await get_shopping_gaps(recipe_id, current_user=current_user, db=db)
    names = _missing_names(gaps["missing_ingredients"])
    added, already, failed = 0, 0, 0
    async with httpx.AsyncClient(headers=_INTERNAL_HEADERS, timeout=5.0) as client:
        # What is already waiting on the list is not added twice.
        try:
            listed = await client.get(f"{INVENTORY_SERVICE_URL}/shopping-list")
            listed.raise_for_status()
            on_list = {" ".join(str(i.get("name", "")).split()).lower() for i in listed.json() if not i.get("checked")}
        except (httpx.HTTPError, ValueError, AttributeError):
            raise HTTPException(status_code=503, detail="Inventory service unavailable")
        for name in names:
            if name.lower() in on_list:
                already += 1
                continue
            try:
                resp = await client.post(f"{INVENTORY_SERVICE_URL}/shopping-list",
                                         json={"name": name, "quantity": 1, "notes": f"For recipe: {recipe.name}"[:300]})
                if resp.status_code in (200, 201):
                    added += 1
                else:
                    failed += 1
            except httpx.HTTPError:
                failed += 1
    if failed and not added:
        raise HTTPException(status_code=503, detail="Inventory service unavailable")
    return {"added": added, "already_on_list": already, "failed": failed, "recipe_id": recipe_id}


# ============================================
# Cooking mode: "I cooked it" (catch-up Task 10; ported from pantrypal_premium 6d1214c without the pantry scope)
# ============================================

class CookRequest(BaseModel):
    reduce_inventory: bool = False
    servings: Optional[int] = Field(None, ge=1, le=1000)   # what was cooked, when the page scaled the recipe


def _scaled_ingredients(ingredients: list, scale: float) -> list:
    out = []
    for ing in ingredients or []:
        if isinstance(ing, dict) and ing.get("scalable", True) and isinstance(ing.get("quantity"), (int, float)) \
                and not isinstance(ing.get("quantity"), bool):
            ing = {**ing, "quantity": ing["quantity"] * scale}
        out.append(ing)
    return out


@router.post("/{recipe_id}/cook")
async def cook_recipe(recipe_id: str, body: CookRequest, current_user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    """Count a cook, and with reduce_inventory take what the recipe used out of the pantry. Each item taken out is
    logged as used ("cooked") by the inventory service in the same step, so the week counts it and the check-in never
    asks about it. Household totals only: no person is recorded against it."""
    from ..gateway_common import INVENTORY_SERVICE_URL, _INTERNAL_HEADERS
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")
    pref = get_or_create_user_preference(db, current_user.id, recipe_id)
    pref.times_cooked = (pref.times_cooked or 0) + 1
    pref.last_cooked = datetime.utcnow()
    db.commit()

    deducted, failed, unreachable = [], 0, False
    if body.reduce_inventory:
        try:
            pantry_items = await _pantry_items_for_match()
        except HTTPException:
            pantry_items, unreachable = [], True      # the cook still counts; nothing is taken out
        ingredients = recipe.ingredients or []
        if body.servings and recipe.servings:
            ingredients = _scaled_ingredients(ingredients, body.servings / recipe.servings)
        matched = get_recipe_matcher(db).match_ingredients_to_pantry(ingredients, pantry_items=pantry_items)
        # Only what matched outright is taken out: a partial or substitute match (a bottle of oil for a spoonful, onion
        # for shallot) is left for the person to adjust. Each pantry item is taken out once, for all its lines.
        wanted: dict = {}
        for item in matched:
            item_id = item.get("pantry_item_id")
            if item_id and item.get("status") == "available":
                wanted[item_id] = min(1000, wanted.get(item_id, 0) + max(1, int(item.get("quantity") or 1)))
        async with httpx.AsyncClient(headers=_INTERNAL_HEADERS, timeout=5.0) as client:
            for item_id, qty in wanted.items():
                try:
                    used = await client.post(f"{INVENTORY_SERVICE_URL}/checkin/cooked/{item_id}", json={"quantity": qty})
                    if used.status_code == 200:
                        out = used.json()
                        deducted.append({"item_id": item_id, "deducted": out.get("used", qty),
                                         "name": out.get("name"), "left": out.get("left")})
                    else:
                        failed += 1
                except (httpx.HTTPError, ValueError):
                    failed += 1
    if deducted:
        await rematch_quietly(db, current_user.id)
    return {"success": True, "times_cooked": pref.times_cooked, "deducted": deducted,
            "failed": failed, "pantry_unreachable": unreachable}


# ============================================
# Recipes by hand (catch-up Task 7; ported from pantrypal_premium 6d1214c without the pantry scope and plan gate)
# ============================================

class IngredientIn(BaseModel):
    quantity: Optional[float] = Field(None, ge=0, le=1_000_000)
    unit: Optional[str] = Field(None, max_length=40)
    item: str = Field(min_length=1, max_length=300)
    notes: Optional[str] = Field(None, max_length=300)
    scalable: bool = True

    @field_validator("item")
    @classmethod
    def _item_not_blank(cls, v):
        if not v.strip():
            raise ValueError("An ingredient needs a name")
        return v.strip()


def _check_steps_and_tags(steps, tags):
    for step in steps or []:
        if len(step) > 5000:
            raise ValueError("A step can be up to 5,000 characters")
    if tags is not None and (len(tags) > 30 or any(len(t) > 50 for t in tags)):
        raise ValueError("Up to 30 tags of up to 50 characters")


NUTRITION_KEYS = {"calories", "protein_g", "carbs_g", "fat_g", "fiber_g", "sugar_g", "sodium_mg"}


def _check_nutrition(v):
    if v is None:
        return v
    if set(v) - NUTRITION_KEYS:
        raise ValueError(f"nutrition takes only {', '.join(sorted(NUTRITION_KEYS))}")
    for k, n in v.items():
        if n is not None and (isinstance(n, bool) or not isinstance(n, (int, float)) or not 0 <= n <= 100_000):
            raise ValueError(f"nutrition {k} must be a number from 0 to 100,000")
    return v


RECIPE_SOURCES = ("manual", "url_import")


class RecipeCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    description: Optional[str] = Field(None, max_length=5000)
    ingredients: List[IngredientIn] = Field(default_factory=list, max_length=200)
    instructions: List[str] = Field(default_factory=list, max_length=200)
    prep_time: Optional[int] = Field(None, ge=0, le=10000)
    cook_time: Optional[int] = Field(None, ge=0, le=10000)
    servings: int = Field(4, ge=1, le=1000)
    difficulty: Optional[str] = Field(None, max_length=50)
    cuisine: Optional[str] = Field(None, max_length=100)
    tags: Optional[List[str]] = None
    nutrition: Optional[dict] = None
    source: str = "manual"
    source_url: Optional[str] = Field(None, max_length=500)  # the original page (url_import only); external_url is 500
    author: Optional[str] = Field(None, max_length=255)
    site_name: Optional[str] = Field(None, max_length=255)

    @field_validator("source")
    @classmethod
    def _known_source(cls, v):
        if v not in RECIPE_SOURCES:
            raise ValueError(f"source must be one of {', '.join(RECIPE_SOURCES)}")
        return v

    @field_validator("name")
    @classmethod
    def _name_not_blank(cls, v):
        if not v.strip():
            raise ValueError("A recipe needs a name")
        return v.strip()

    @field_validator("nutrition")
    @classmethod
    def _nutrition(cls, v):
        return _check_nutrition(v)

    @model_validator(mode="after")
    def _steps_and_tags(self):
        _check_steps_and_tags(self.instructions, self.tags)
        return self


class RecipeUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    description: Optional[str] = Field(None, max_length=5000)
    ingredients: Optional[List[IngredientIn]] = Field(None, max_length=200)
    instructions: Optional[List[str]] = Field(None, max_length=200)
    prep_time: Optional[int] = Field(None, ge=0, le=10000)
    cook_time: Optional[int] = Field(None, ge=0, le=10000)
    servings: Optional[int] = Field(None, ge=1, le=1000)
    difficulty: Optional[str] = Field(None, max_length=50)
    cuisine: Optional[str] = Field(None, max_length=100)
    tags: Optional[List[str]] = None
    nutrition: Optional[dict] = None

    @field_validator("name")
    @classmethod
    def _name_not_blank(cls, v):
        if v is not None and not v.strip():
            raise ValueError("A recipe needs a name")
        return v.strip() if v is not None else v

    @field_validator("nutrition")
    @classmethod
    def _nutrition(cls, v):
        return _check_nutrition(v)

    @model_validator(mode="after")
    def _steps_and_tags(self):
        _check_steps_and_tags(self.instructions, self.tags)
        return self


# Fields an edit may clear by sending null; the rest keep their value when null is sent.
CLEARABLE = {"description", "prep_time", "cook_time", "difficulty", "cuisine", "nutrition"}


def _scaled_name(name: str, servings: int) -> str:
    suffix = f" ({servings} servings)"
    return (name or "Recipe")[:255 - len(suffix)] + suffix     # the column holds 255


class ScaleSaveRequest(BaseModel):
    servings: int = Field(ge=1, le=1000)


def _normalized_recipe_fields(db: Session, ingredients: List[dict]) -> dict:
    matcher = get_recipe_matcher(db)
    return {
        "normalized_ingredients": matcher.normalize_ingredients_for_storage(ingredients),
        "normalized_ingredient_names": matcher.normalized_names_for_storage(ingredients),
    }


@router.post("", status_code=201)
async def create_recipe(body: RecipeCreate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Make a recipe by hand (or save a link's preview, Task 9). Every household member sees it."""
    ingredients = [i.model_dump() for i in body.ingredients]
    now = datetime.utcnow()
    recipe = Recipe(
        id=str(_uuid.uuid4()),
        imported_by_user_id=current_user.id,
        name=body.name,
        description=body.description,
        ingredients=ingredients,
        **_normalized_recipe_fields(db, ingredients),
        instructions=body.instructions,
        prep_time=body.prep_time,
        cook_time=body.cook_time,
        total_time=(body.prep_time or 0) + (body.cook_time or 0) or None,
        servings=body.servings,
        difficulty=body.difficulty,
        cuisine=body.cuisine,
        tags=body.tags or [],
        nutrition=body.nutrition,
        source=body.source,
        external_url=body.source_url,
        author=body.author,
        site_name=body.site_name,
        created_at=now,
        updated_at=now,
    )
    db.add(recipe)
    db.commit()
    await rematch_quietly(db, current_user.id)
    db.refresh(recipe)
    return recipe.to_dict(user_prefs=get_user_preference(db, current_user.id, recipe.id))


@router.patch("/{recipe_id}")
async def update_recipe(recipe_id: str, body: RecipeUpdate, current_user: User = Depends(get_current_user),
                        db: Session = Depends(get_db)):
    """Edit a recipe: only the fields sent change. Any household member may (recipes are shared)."""
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")
    for field, value in body.model_dump(exclude_unset=True).items():
        if value is None and field not in CLEARABLE:
            continue
        setattr(recipe, field, value)
    if body.ingredients is not None:
        normalized = _normalized_recipe_fields(db, recipe.ingredients or [])
        recipe.normalized_ingredients = normalized["normalized_ingredients"]
        recipe.normalized_ingredient_names = normalized["normalized_ingredient_names"]
    if {"prep_time", "cook_time"} & body.model_fields_set:
        recipe.total_time = (recipe.prep_time or 0) + (recipe.cook_time or 0) or None
    recipe.updated_at = datetime.utcnow()
    db.commit()
    if body.ingredients is not None:
        await rematch_quietly(db, current_user.id)
    db.refresh(recipe)
    return recipe.to_dict(user_prefs=get_user_preference(db, current_user.id, recipe_id))


@router.post("/{recipe_id}/scale-save", status_code=201)
async def scale_and_save(recipe_id: str, body: ScaleSaveRequest, current_user: User = Depends(get_current_user),
                         db: Session = Depends(get_db)):
    """Save a copy of a recipe for another number of servings. Ingredients marked not scalable keep their amount."""
    recipe = db.query(Recipe).filter(Recipe.id == recipe_id).first()
    if not recipe:
        raise HTTPException(status_code=404, detail="Recipe not found")
    scale = body.servings / max(1, recipe.servings or 1)
    scaled_ingredients = []
    for ing in (recipe.ingredients or []):
        if not isinstance(ing, dict):          # an imported line kept as plain text: nothing to scale
            scaled_ingredients.append(ing)
            continue
        ing_copy = dict(ing)
        q = ing_copy.get("quantity")
        if ing_copy.get("scalable", True) and isinstance(q, (int, float)) and not isinstance(q, bool):
            ing_copy["quantity"] = max(round(q * scale, 3), 0.001) if q > 0 else q
            ing_copy.pop("display", None)      # an imported "1 1/2 cups" no longer says the amount
        scaled_ingredients.append(ing_copy)
    now = datetime.utcnow()
    scaled = Recipe(
        id=str(_uuid.uuid4()),
        imported_by_user_id=current_user.id,
        name=_scaled_name(recipe.name, body.servings),
        description=recipe.description,
        ingredients=scaled_ingredients,
        **_normalized_recipe_fields(db, scaled_ingredients),
        instructions=recipe.instructions,
        prep_time=recipe.prep_time,
        cook_time=recipe.cook_time,
        total_time=recipe.total_time,
        servings=body.servings,
        difficulty=recipe.difficulty,
        cuisine=recipe.cuisine,
        tags=recipe.tags,
        nutrition=recipe.nutrition,
        category=recipe.category,
        source="manual",
        external_url=recipe.external_url,   # the copy keeps the original's credit
        author=recipe.author,
        site_name=recipe.site_name,
        created_at=now,
        updated_at=now,
    )
    db.add(scaled)
    db.commit()
    await rematch_quietly(db, current_user.id)
    db.refresh(scaled)
    return scaled.to_dict(user_prefs=get_user_preference(db, current_user.id, scaled.id))


@router.delete("/{recipe_id}")
async def delete_recipe(
    recipe_id: str,
    current_user: User = Depends(get_current_user),  # Any user can delete shared recipes
    db: Session = Depends(get_db),
    storage: LocalStorageService = Depends(get_local_storage_service)
):
    """
    Delete a shared recipe and its image
    Any authenticated user can delete (collaborative household model)
    """
    import_service = get_recipe_import_service(db, storage)
    deleted = await import_service.delete_recipe(recipe_id=recipe_id)

    if not deleted:
        raise HTTPException(status_code=404, detail="Recipe not found")

    return {"success": True, "message": "Recipe deleted"}
