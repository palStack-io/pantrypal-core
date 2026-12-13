"""
The check-in (research wave 1, PANTRYPAL_ROADMAP 5b "used it, or tossed it?"): everything past its date, one card after
another, answered with one tap. Tracking what happens to food is itself what lowered household waste in the Norwegian
trial (both arms), so the answers are the feature; they are kept per pantry and never turned into a score.

Pure query rules live here so they can be tested on SQLite without the routes.
"""
from datetime import date, datetime, timedelta
from typing import List

from sqlalchemy.orm import Session

from app.models import ItemDB, ItemOutcomeDB

OUTCOMES = ("used", "tossed", "some", "kept", "skipped")
GONE = ("used", "tossed", "some")      # the item leaves the pantry
REST_DAYS = 7                          # "still good" or Skip keeps an item out of the check-in for a week
# Research wave 2 (roadmap 5e): cooking from the meal plan with "take what I used out of the pantry" logs each
# ingredient as COOKED, which counts as used in time. It is not a check-in answer (OUTCOMES), so the check-in's own
# counts are unchanged, but an item cooked with in the last week is never asked about ("did you use it?" right after
# cooking it would be absurd).
COOKED = "cooked"
RESTING = ("kept", "skipped", COOKED)


def due(db: Session, today: date) -> List[ItemDB]:
    """Items past their date (oldest first) that nobody kept, skipped or cooked with in the last week."""
    since = datetime.combine(today - timedelta(days=REST_DAYS), datetime.min.time())
    resting = {r.item_id for r in db.query(ItemOutcomeDB.item_id).filter(
        ItemOutcomeDB.outcome.in_(RESTING),
        ItemOutcomeDB.created_at >= since, ItemOutcomeDB.item_id.isnot(None))}
    items = (db.query(ItemDB)
             .filter(ItemDB.expiry_date.isnot(None), ItemDB.expiry_date < today)
             .order_by(ItemDB.expiry_date, ItemDB.id).all())
    return [i for i in items if i.id not in resting]


def record(db: Session, item: ItemDB, outcome: str, user_id, new_expiry=None) -> ItemOutcomeDB:
    """Log the answer, then do what it says: gone answers remove the item; "kept" may move its date."""
    row = ItemOutcomeDB(item_id=item.id, name=item.name, quantity=item.quantity,
                        expiry_date=item.expiry_date, outcome=outcome, user_id=user_id)
    db.add(row)
    if outcome in GONE:
        db.delete(item)
    elif outcome == "kept" and new_expiry:
        item.expiry_date = new_expiry
        item.updated_date = datetime.utcnow()
    db.commit()
    return row


def use_in_cooking(db: Session, item: ItemDB, quantity: int, user_id) -> ItemOutcomeDB:
    """Take what a cooked meal used out of the pantry, and log it as used (roadmap 5e). The row snapshots the name, the
    amount USED and the date, so the week's summary still reads after the item is gone; at zero the item is removed."""
    used = max(1, min(int(quantity or 1), int(item.quantity or 1)))
    row = ItemOutcomeDB(item_id=item.id, name=item.name, quantity=used,
                        expiry_date=item.expiry_date, outcome=COOKED, user_id=user_id)
    db.add(row)
    left = int(item.quantity or 0) - used
    if left <= 0:
        db.delete(item)
    else:
        item.quantity = left
        item.updated_date = datetime.utcnow()
    db.commit()
    return row


def week(db: Session, start: date) -> dict:
    """The pantry's week (Monday to Monday, UTC), wins first (roadmap 5e). Counts only: there are no prices yet.

    used_checkin  check-in answers "used" and "some of each"
    cooked        ingredients taken out by cooking from the plan
    used          the two together: "used in time"
    lost          "tossed" and "some of each" (some of it went), shown second and smaller
    base          everything the week's figures are made of (each row once), for "from the N you checked in on or cooked with"
    """
    lo = datetime.combine(start, datetime.min.time())
    hi = lo + timedelta(days=7)
    rows = (db.query(ItemOutcomeDB.outcome)
            .filter(ItemOutcomeDB.created_at >= lo, ItemOutcomeDB.created_at < hi,
                    ItemOutcomeDB.outcome.in_(GONE + (COOKED,)))
            .all())
    by = {}
    for (o,) in rows:
        by[o] = by.get(o, 0) + 1
    used_checkin = by.get("used", 0) + by.get("some", 0)
    cooked = by.get(COOKED, 0)
    return {"week_start": start.isoformat(), "used": used_checkin + cooked, "used_checkin": used_checkin,
            "cooked": cooked, "lost": by.get("tossed", 0) + by.get("some", 0), "base": len(rows)}


def week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())
