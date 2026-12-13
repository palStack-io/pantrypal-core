"""
"Opened it", "Moved to the freezer" and their undo (research wave 4, roadmap 5f, dates).

Each change records the fields it touched in `prev_state` so one tap can put them back. A later hand edit of the date
or the place clears it (the routes do that), so undo never overwrites something the person typed afterwards.
Rules for the new dates are in `app/foodkeeper.py`.
"""
import json
from datetime import date, datetime

from app import foodkeeper as FK
from app.models import ItemDB

FREEZER = "Freezer"
_FIELDS = ("expiry_date", "location", "date_kind", "date_source", "opened_on", "frozen_on")


class Refused(Exception):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def product_for(item: ItemDB) -> dict | None:
    by_id = FK.by_id(item.foodkeeper_id)
    if by_id and (item.category or "").strip().lower() == "frozen":
        return FK.bought_frozen(by_id)          # a raw row saved for a Frozen item keeps its freezer time only
    return by_id or FK.match(item.name, item.category)


def _remember(item: ItemDB, action: str):
    state = {k: getattr(item, k) for k in _FIELDS}
    state = {k: (v.isoformat() if isinstance(v, date) else v) for k, v in state.items()}
    item.prev_state = json.dumps({"action": action, **state})


def mark_opened(item: ItemDB, today: date) -> dict:
    """Record the opening; bring the date forward if FoodKeeper has an after-opening time.

    {"moved": the date changed, "keep_in_fridge": the time is FoodKeeper's fridge time for an item kept in the pantry}
    """
    if item.opened_on is not None:
        raise Refused("already_opened")
    p = product_for(item)
    place = FK.place_of(item.location)
    days, where = FK.opened_days(p, place)
    new = FK.opened(item.expiry_date, days, today)
    _remember(item, "opened")
    moved = new != item.expiry_date
    item.opened_on = today
    if moved:
        item.expiry_date = new
        item.date_source = "opened"
        if p and item.foodkeeper_id is None:
            item.foodkeeper_id = p["id"]
    item.updated_date = datetime.utcnow()
    return {"moved": moved, "keep_in_fridge": moved and place == "pantry" and where == "fridge"}


def mark_frozen(item: ItemDB, today: date) -> dict:
    """Move to the freezer; set today + FoodKeeper's freezer time when known. {"moved": the date changed}

    Refused (nothing changes): FoodKeeper says freezing is not recommended, or the date has passed and was not marked
    best before.
    """
    if FK.place_of(item.location) == "freezer":
        raise Refused("already_frozen")
    p = product_for(item)
    new, refusal = FK.frozen(item.expiry_date, item.date_kind, p.get("freezer") if p else None, today)
    if refusal:
        raise Refused(refusal)
    _remember(item, "frozen")
    moved = new != item.expiry_date
    item.location = FREEZER
    item.frozen_on = today
    if moved:
        item.expiry_date = new
        item.date_source = "freezer"
        item.date_kind = "best_before"     # freezer times are for quality; frozen food stays safe
        if p and item.foodkeeper_id is None:
            item.foodkeeper_id = p["id"]
    item.updated_date = datetime.utcnow()
    return {"moved": moved}


def undo(item: ItemDB) -> str:
    if not item.prev_state:
        raise Refused("nothing_to_undo")
    state = json.loads(item.prev_state)
    for k in _FIELDS:
        v = state.get(k)
        if k in ("expiry_date", "opened_on", "frozen_on") and v:
            v = date.fromisoformat(v)
        setattr(item, k, v)
    item.prev_state = None
    item.updated_date = datetime.utcnow()
    return state["action"]
