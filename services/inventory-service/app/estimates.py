"""
One ladder per line: the best price and the best date we can say "about" for each line of a shop, each with where it
came from, for the review list a typed list or a barcode run ends on.

Price, best source first: the line's own price > what you paid last time (`app/prices.py`).
Date, most accurate first: USDA FoodKeeper by the catalog's match for the barcode, then by name (`app/foodkeeper.py`;
"package" means FoodKeeper says to use the printed date, so we ask instead of guessing) > a shelf life the line carries
> the rough category span (never for a use-by item).
A printed or typed date never reaches here: the client keeps it. No rung invents a value.

Ported from pantrypal_premium 6d1214c: services/inventory-service/app/estimates.py. Core has no shared price or date
pool and no US-average price lookup, so those rungs are gone; nothing here calls out of the server.
"""
from datetime import date, timedelta
from typing import Optional

from sqlalchemy.orm import Session

from app import catalog
from app import foodkeeper as FK
from app import prices as P

_FRIDGE = {"dairy", "meat & seafood", "produce", "deli"}


def default_place(category: Optional[str]) -> str:
    """Where a line most likely goes when nobody said."""
    c = (category or "").strip().lower()
    return "Freezer" if c == "frozen" else "Refrigerator" if c in _FRIDGE else "Pantry"


def _price(db: Session, ln: dict, today: date) -> Optional[dict]:
    cents = ln.get("receipt_price_cents")
    if cents and cents > 0:
        unit = P.unit_price(cents, ln.get("receipt_quantity"))
        return {"cents": unit, "unit": None, "source": "receipt", "as_of": today.isoformat()}
    mine = P.last_price(db, name=ln.get("name"), barcode=ln.get("barcode"))
    if mine:
        return {"cents": mine.unit_price_cents, "unit": None, "source": "yours", "as_of": mine.bought_on.isoformat()}
    return None


def _fk_by_id(fk_id: int, location: Optional[str], category: Optional[str] = None) -> Optional[dict]:
    place = FK.place_of(location)
    p = next((x for x in FK.products() if x["id"] == fk_id), None)
    if (category or "").strip().lower() == "frozen":
        p = FK.bought_frozen(p)                 # a raw row for a Frozen item: freezer time only
    if not p or not place:
        return None
    span = p.get(place)
    if span == "package":
        return {"product": {"id": fk_id}, "package": True}
    return {"product": {"id": fk_id}, "days": span} if isinstance(span, list) else None


def _date(db: Session, ln: dict, today: date) -> Optional[dict]:
    def out(days, source, fk=None, rough=False):
        return {"expiry_date": (today + timedelta(days=days)).isoformat(), "source": source, "rough": rough,
                "foodkeeper_id": fk}

    cat = catalog.lookup(db, ln.get("barcode"))
    est = _fk_by_id(cat["foodkeeper_id"], ln.get("location"), ln.get("category")) if cat and cat.get("foodkeeper_id") else None
    est = est or FK.estimate(ln.get("name") or "", ln.get("category"), ln.get("location"))
    if est and est.get("package"):
        return {"expiry_date": None, "source": "package", "rough": False, "foodkeeper_id": est["product"]["id"]}
    if est and est.get("days"):
        return out(est["days"][0], "foodkeeper", est["product"]["id"])
    shelf = ln.get("shelf_life_days")
    if shelf and shelf > 0:
        return out(int(shelf), "receipt")
    if ln.get("date_kind") == "use_by":
        return None
    rough = FK.category_estimate(ln.get("category"), ln.get("location"))
    if rough:
        return out(rough["days"][0], "category", rough=True)
    return None


def estimate_line(db: Session, ln: dict, today: date) -> dict:
    return {"price": _price(db, ln, today), "date": _date(db, ln, today)}
