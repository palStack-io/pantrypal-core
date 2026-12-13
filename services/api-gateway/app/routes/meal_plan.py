"""
Meal plan routes: a household calendar of planned meals, built from the recipes
you already have, with a calendar download.

CORE IS SINGLE-TENANT, so the plan belongs to the install: every signed-in user
sees and edits the same calendar, as they do recipes. There is no pantry id to
scope by.

Core has no tiers and no AI: entries (with leftovers, cues and reminders), mark-cooked
(through the recipe cook, so used items leave the pantry), suggestions ranked from the
household's own recipes (no model), plan -> shopping list, meal times, and a one-off
.ics download. Catch-up Task 12 ported the revamp from pantrypal_premium 6d1214c.
"""
import logging
import os
import uuid as _uuid
from datetime import date, datetime, timedelta
from typing import List, Literal, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import HouseholdSettings, MealPlanEntry, Recipe, User, UserRecipePreference
from ..recipe_matcher import get_recipe_matcher
from ..services.mealplan_ics import build_ics, normalize_hhmm, normalize_meal_times
from ..services.mealplan_planner import build_plans

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/meal-plan", tags=["meal-plan"])

Slot = Literal["breakfast", "lunch", "dinner", "snack"]

MAX_RANGE_DAYS = 93
MAX_BULK = 100
EXPIRING_DAYS = 7
RECIPE_POOL_LIMIT = 400


# ============================================
# Request models
# ============================================

class EntryIn(BaseModel):
    plan_date: date
    slot: Slot
    recipe_id: Optional[str] = None
    title: Optional[str] = Field(default=None, max_length=255)
    servings: Optional[int] = Field(default=None, ge=1, le=99)
    notes: Optional[str] = Field(default=None, max_length=2000)
    source: Literal["manual", "suggested"] = "manual"


class EntryPatch(BaseModel):
    plan_date: Optional[date] = None
    slot: Optional[Slot] = None
    title: Optional[str] = Field(default=None, max_length=255)
    servings: Optional[int] = Field(default=None, ge=1, le=99)
    notes: Optional[str] = Field(default=None, max_length=2000)
    cue: Optional[str] = Field(default=None, max_length=160)
    remind_time: Optional[str] = Field(default=None, max_length=5)


class LeftoversIn(BaseModel):
    plan_date: Optional[date] = None
    slot: Optional[Slot] = None
    title: Optional[str] = Field(default=None, max_length=255)


class SuggestIn(BaseModel):
    start: date
    days: int = Field(default=7, ge=1, le=14)
    slots: List[Slot] = Field(default_factory=lambda: ["dinner"], min_length=1, max_length=4)


class CookedIn(BaseModel):
    reduce_inventory: bool = False


class MealTimesIn(BaseModel):
    times: dict


class BulkIn(BaseModel):
    entries: List[EntryIn] = Field(min_length=1, max_length=MAX_BULK)


class RangeIn(BaseModel):
    start: date
    end: date


# ============================================
# Helpers
# ============================================

def _check_range(start: date, end: date) -> None:
    if end < start:
        raise HTTPException(status_code=400, detail="end must not be before start")
    if (end - start).days > MAX_RANGE_DAYS:
        raise HTTPException(status_code=400, detail=f"Range is limited to {MAX_RANGE_DAYS} days")


def _entry_dict(e: MealPlanEntry, recipe: Optional[Recipe] = None) -> dict:
    return {
        "id": e.id,
        "plan_date": e.plan_date.isoformat(),
        "slot": e.slot,
        "recipe_id": e.recipe_id,
        "title": e.title,
        "servings": e.servings,
        "notes": e.notes,
        "source": e.source,
        "cooked_at": e.cooked_at.isoformat() if e.cooked_at else None,
        "image_url": recipe.image_url if recipe else None,
        "total_time": recipe.total_time if recipe else None,
        "leftover_of": e.leftover_of,
        "cue": e.cue,
        "remind_time": e.remind_time,
    }


def _entries_in_range(db: Session, start: date, end: date) -> List[MealPlanEntry]:
    return (
        db.query(MealPlanEntry)
        .filter(MealPlanEntry.plan_date >= start, MealPlanEntry.plan_date <= end)
        .order_by(MealPlanEntry.plan_date, MealPlanEntry.created_at)
        .all()
    )


def _recipes_by_id(db: Session, ids: set) -> dict:
    if not ids:
        return {}
    return {r.id: r for r in db.query(Recipe).filter(Recipe.id.in_(ids)).all()}


def _make_entry(db: Session, user: User, body: EntryIn) -> MealPlanEntry:
    title = (body.title or "").strip()
    recipe = None
    if body.recipe_id:
        recipe = db.query(Recipe).filter(Recipe.id == body.recipe_id).first()
        if not recipe:
            raise HTTPException(status_code=404, detail="Recipe not found")
        title = title or recipe.name
    if not title:
        raise HTTPException(status_code=422, detail="Pick a recipe or type a title")

    return MealPlanEntry(
        id=str(_uuid.uuid4()),
        plan_date=body.plan_date,
        slot=body.slot,
        recipe_id=recipe.id if recipe else None,
        title=title,
        servings=body.servings or (recipe.servings if recipe else None),
        notes=(body.notes or None),
        source=body.source,
        created_by_user_id=_creator_id(db, user),
    )


def _entry_or_404(db: Session, entry_id: str) -> MealPlanEntry:
    e = db.query(MealPlanEntry).filter(MealPlanEntry.id == entry_id).first()
    if not e:
        raise HTTPException(status_code=404, detail="Meal plan entry not found")
    return e


def _household_settings(db: Session) -> HouseholdSettings:
    row = db.get(HouseholdSettings, 1)
    if row is None:
        try:
            with db.begin_nested():               # two first saves at once: the second finds the first's row
                row = HouseholdSettings(id=1, meal_times=None)
                db.add(row)
        except IntegrityError:
            row = db.get(HouseholdSettings, 1)
    return row


def _creator_id(db: Session, user: User) -> Optional[str]:
    """The signed-in person's id, or None for the stand-in user of sign-in-off or an API key (no row to point at)."""
    return user.id if user and db.get(User, user.id) is not None else None


async def _fetch_pantry_items() -> list:
    from . import recipes as recipe_routes
    return await recipe_routes._pantry_items_for_match()   # 503 when the inventory service cannot be reached


def _expiring_from_items(db: Session, items: list) -> list:
    """Expiring-soon items by the matcher's own definition, so suggestions never disagree with the Recipes tab."""
    index = get_recipe_matcher(db)._build_pantry_index(items, EXPIRING_DAYS)
    return [{"name": c["name"], "normalized": c["normalized"], "expires_on": c["expiry_date"].date()}
            for c in index if c.get("expiring") and c.get("expiry_date") and c.get("normalized")]


def _recipe_pool(db: Session) -> list:
    rows = db.query(Recipe).order_by(Recipe.name).limit(RECIPE_POOL_LIMIT).all()
    matcher = get_recipe_matcher(db)
    # A recipe saved before ingredients were normalised on save (a Mealie import, or one older than catch-up Task 7)
    # has no stored names: work them out here, or it could never be suggested for what is expiring.
    return [{
        "id": r.id, "name": r.name, "ingredients": r.ingredients or [],
        "normalized_names": r.normalized_ingredient_names or matcher.normalized_names_for_storage(r.ingredients or []),
        "total_time": r.total_time,
        "cuisine": r.cuisine, "tags": r.tags or [],
        "category": r.category if isinstance(r.category, list) else ([r.category] if r.category else []),
        "servings": r.servings,
    } for r in rows]


# ============================================
# Meal times (the household's; used by the calendar download)
# ============================================

@router.get("/times")
async def get_meal_times(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.get(HouseholdSettings, 1)
    return {"times": normalize_meal_times(row.meal_times if row else None)}


@router.put("/times")
async def set_meal_times(body: MealTimesIn, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Anyone in the household sets its meal times (they only place events in the calendar download). Hosted limits
    this to a pantry's owner or admins; Core's admin check would lock it on an install with sign-in off."""
    row = _household_settings(db)
    try:
        # Only the slots sent change; the others keep their saved times (not the defaults).
        times = normalize_meal_times({**(row.meal_times or {}), **(body.times or {})})
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    row.meal_times = times
    db.commit()
    return {"times": times}


# ============================================
# Calendar entries
# ============================================

@router.get("")
async def list_entries(
    start: date = Query(...),
    end: date = Query(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _check_range(start, end)
    rows = _entries_in_range(db, start, end)
    recipes = _recipes_by_id(db, {e.recipe_id for e in rows if e.recipe_id})
    return {"entries": [_entry_dict(e, recipes.get(e.recipe_id)) for e in rows]}


@router.post("/entries", status_code=201)
async def create_entry(
    body: EntryIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    entry = _make_entry(db, current_user, body)
    db.add(entry)
    db.commit()
    db.refresh(entry)
    recipes = _recipes_by_id(db, {entry.recipe_id} if entry.recipe_id else set())
    return _entry_dict(entry, recipes.get(entry.recipe_id))


@router.post("/entries/bulk", status_code=201)
async def create_entries_bulk(
    body: BulkIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """All-or-nothing: one bad recipe id rejects the whole batch."""
    made = [_make_entry(db, current_user, e) for e in body.entries]
    db.add_all(made)
    db.commit()
    recipes = _recipes_by_id(db, {e.recipe_id for e in made if e.recipe_id})
    return {"entries": [_entry_dict(e, recipes.get(e.recipe_id)) for e in made]}


@router.patch("/entries/{entry_id}")
async def update_entry(
    entry_id: str,
    body: EntryPatch,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    e = _entry_or_404(db, entry_id)
    data = body.model_dump(exclude_unset=True)
    if "title" in data:
        title = (data["title"] or "").strip()
        if not title:
            raise HTTPException(status_code=422, detail="Title cannot be empty")
        e.title = title
    for field in ("plan_date", "slot", "servings", "notes"):
        if field in data:
            setattr(e, field, data[field])
    if "cue" in data:
        e.cue = (data["cue"] or "").strip() or None
    if "remind_time" in data:
        try:
            e.remind_time = normalize_hhmm(data["remind_time"])
        except ValueError as err:
            raise HTTPException(status_code=422, detail=str(err))
    e.updated_at = datetime.utcnow()  # calendars compare SEQUENCE off this
    db.commit()
    db.refresh(e)
    recipes = _recipes_by_id(db, {e.recipe_id} if e.recipe_id else set())
    return _entry_dict(e, recipes.get(e.recipe_id))


@router.post("/entries/{entry_id}/leftovers", status_code=201)
async def plan_leftovers(
    entry_id: str,
    body: LeftoversIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Plan the leftovers of a meal: a second entry (default: next day's lunch) pointing back at the first. One set
    per meal, and no leftovers of leftovers. Left off the shopping list so ingredients are not counted twice."""
    src = _entry_or_404(db, entry_id)
    if src.leftover_of:
        raise HTTPException(status_code=422, detail="That meal is already leftovers.")
    if db.query(MealPlanEntry).filter(MealPlanEntry.leftover_of == src.id).first():
        raise HTTPException(status_code=409, detail="Leftovers are already planned for this meal.")
    title = (body.title or "").strip() or f"Leftovers: {src.title}"
    row = MealPlanEntry(
        id=str(_uuid.uuid4()),
        plan_date=body.plan_date or (src.plan_date + timedelta(days=1)),
        slot=body.slot or "lunch",
        recipe_id=src.recipe_id, title=title[:255], servings=src.servings, source="manual",
        created_by_user_id=_creator_id(db, current_user), leftover_of=src.id,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    recipes = _recipes_by_id(db, {row.recipe_id} if row.recipe_id else set())
    return _entry_dict(row, recipes.get(row.recipe_id))


@router.delete("/entries/{entry_id}", status_code=204)
async def delete_entry(
    entry_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.delete(_entry_or_404(db, entry_id))
    db.commit()
    return Response(status_code=204)


@router.post("/entries/{entry_id}/cooked")
async def mark_entry_cooked(
    entry_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    body: Optional[CookedIn] = None,
):
    """Mark a planned meal cooked. A recipe-backed entry goes through the recipe cook, so the cook count and (with
    reduce_inventory) taking what was used out of the pantry behave as they do from the recipe page; what is taken out
    counts as used in time this week."""
    e = _entry_or_404(db, entry_id)
    deducted, extra = [], {}
    # Leftovers are the same food again: they were cooked (and taken out of the pantry) with the meal they come from.
    if e.recipe_id and not e.leftover_of:
        from . import recipes as recipe_routes
        cooked = await recipe_routes.cook_recipe(
            e.recipe_id, recipe_routes.CookRequest(reduce_inventory=bool(body and body.reduce_inventory),
                                                   servings=e.servings),
            current_user=current_user, db=db)
        deducted = (cooked or {}).get("deducted", [])
        extra = {k: cooked[k] for k in ("failed", "pantry_unreachable") if cooked and k in cooked}
    e.cooked_at = datetime.utcnow()
    e.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(e)
    recipes = _recipes_by_id(db, {e.recipe_id} if e.recipe_id else set())
    return {**_entry_dict(e, recipes.get(e.recipe_id)), "deducted": deducted, **extra}


# ============================================
# Suggestions: the household's own recipes, ranked (no model, nothing saved)
# ============================================

@router.post("/suggestions")
async def suggest_plans(body: SuggestIn, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Up to three candidate plans from the household's recipes that use up what is about to expire. Persists
    nothing and calls no model. A recipe with anyone's allergen, or the asking person's diet, is left out."""
    from ..services.restrictions import restriction_warnings, restrictions_for

    eff = restrictions_for(db, current_user.id)

    def violates(recipe: dict) -> bool:
        return bool(restriction_warnings(recipe.get("ingredients"), eff["dietary"], eff["allergens"]))

    items = await _fetch_pantry_items()
    plans = build_plans(_recipe_pool(db), _expiring_from_items(db, items), start=body.start, days=body.days,
                        slots=body.slots, violates=violates)
    return {"plans": plans}


# ============================================
# Shopping list
# ============================================

@router.post("/shopping-list")
async def plan_to_shopping_list(
    body: RangeIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Add what the planned recipes are missing to the shopping list, once per
    ingredient however many meals need it. Missing ingredients come from the
    per-user match results, which are refreshed first."""
    _check_range(body.start, body.end)
    # Leftovers are the same food again: counting their recipe twice would double the shopping list.
    rows = [e for e in _entries_in_range(db, body.start, body.end)
            if e.recipe_id and not e.cooked_at and not e.leftover_of]
    recipe_ids = {e.recipe_id for e in rows}
    if not recipe_ids:
        return {"added": 0, "recipes": 0}

    from . import recipes as recipe_routes
    try:
        await recipe_routes.rematch_user(db, current_user.id)
    except recipe_routes.PantryItemsUnavailable:
        raise HTTPException(status_code=503, detail="Couldn't read your pantry just now. Please try again.")

    prefs = db.query(UserRecipePreference).filter(
        UserRecipePreference.user_id == current_user.id,
        UserRecipePreference.recipe_id.in_(recipe_ids),
    ).all()

    missing: dict = {}  # lowercase name -> first-seen display name
    for pref in prefs:
        for ing in pref.missing_ingredients or []:
            name = ing if isinstance(ing, str) else (ing.get("item") or ing.get("name") or "")
            name = str(name).strip()
            if name:
                missing.setdefault(name.lower(), name)

    inventory_url = os.getenv("INVENTORY_SERVICE_URL", "http://inventory-service:8001")
    token = os.getenv("INTERNAL_SERVICE_TOKEN", "")
    headers = {"X-Internal-Token": token} if token else {}
    added, already, failed = 0, 0, 0
    async with httpx.AsyncClient(headers=headers, timeout=5.0) as client:
        # What is already waiting on the list is not added twice (as for a recipe's own Add to list).
        try:
            listed = await client.get(f"{inventory_url}/shopping-list")
            listed.raise_for_status()
            waiting = {" ".join(str(i.get("name", "")).split()).lower() for i in listed.json() if not i.get("checked")}
        except (httpx.HTTPError, ValueError, AttributeError):
            raise HTTPException(status_code=503, detail="Couldn't reach your shopping list just now. Please try again.")
        for key, name in missing.items():
            if " ".join(key.split()) in waiting:
                already += 1
                continue
            try:
                resp = await client.post(
                    f"{inventory_url}/shopping-list",
                    json={"name": name[:200], "quantity": 1, "notes": "For your meal plan"},
                )
                if resp.status_code in (200, 201):
                    added += 1
                else:
                    failed += 1
            except httpx.HTTPError:
                failed += 1
                logger.warning("Could not add %r to the shopping list", name)
    if failed and not added:
        raise HTTPException(status_code=503, detail="Couldn't reach your shopping list just now. Please try again.")
    return {"added": added, "already_on_list": already, "failed": failed, "recipes": len(recipe_ids)}


# ============================================
# Calendar export
# ============================================

@router.get("/export.ics")
async def export_ics(
    start: date = Query(...),
    end: date = Query(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """One-off download. A snapshot: it does not update when the plan changes."""
    _check_range(start, end)
    entries = [{
        "id": e.id, "plan_date": e.plan_date, "slot": e.slot, "title": e.title,
        "servings": e.servings, "notes": e.notes, "updated_at": e.updated_at,
        "cue": e.cue, "remind_time": e.remind_time,
    } for e in _entries_in_range(db, start, end)]
    settings = db.get(HouseholdSettings, 1)
    return Response(
        content=build_ics(entries, name="PantryPal meal plan",
                          slot_times=normalize_meal_times(settings.meal_times if settings else None)),
        media_type="text/calendar",  # Starlette appends the charset itself
        headers={"Content-Disposition": f'attachment; filename="meal-plan-{start.isoformat()}.ics"'},
    )
