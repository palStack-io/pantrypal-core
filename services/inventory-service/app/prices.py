"""
What people paid: the price typed in, or a list line's own price, and "you paid ... last time" for the same thing.

Ported from pantrypal_premium 6d1214c: services/inventory-service/app/prices.py, without the pantry id (Core has one
household). Pure rules here so they can be tested on SQLite without the routes.
"""
import re
from datetime import date
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.models import ItemPriceDB

SOURCES = ("receipt", "typed")
_WORD = re.compile(r"[a-z0-9]+")


def name_key(name: str) -> str:
    """"Organic Bananas " and "organic  bananas" are the same thing bought again; plurals fold to one."""
    words = [w[:-1] if w.endswith("s") and len(w) > 3 else w for w in _WORD.findall((name or "").lower())]
    return " ".join(words)


def unit_price(total_cents: Optional[int], quantity: Optional[int]) -> Optional[int]:
    if total_cents is None or total_cents <= 0:
        return None
    q = quantity if quantity and quantity > 0 else 1
    return int(round(total_cents / q))


def record(db: Session, rows: Iterable[dict], user_id: Optional[str], today: date) -> list[ItemPriceDB]:
    """One row per priced purchase. A row with no usable price is skipped, never guessed."""
    made = []
    for r in rows:
        qty = int(r.get("quantity") or 1)
        unit = r.get("unit_price_cents") or unit_price(r.get("line_total_cents"), qty)
        if not unit or unit <= 0 or not (r.get("name") or "").strip():
            continue
        row = ItemPriceDB(
            item_id=r.get("item_id"), name=r["name"].strip(), name_key=name_key(r["name"]),
            barcode=(r.get("barcode") or None), store=(r.get("store") or None), quantity=max(qty, 1),
            unit_price_cents=int(unit), line_total_cents=r.get("line_total_cents"),
            currency=(r.get("currency") or "USD").upper()[:3],
            source=r.get("source") if r.get("source") in SOURCES else "typed",
            bought_on=r.get("bought_on") or today, user_id=user_id)
        db.add(row)
        made.append(row)
    db.commit()
    return made


def last_price(db: Session, *, item_id: Optional[int] = None, name: Optional[str] = None,
               barcode: Optional[str] = None) -> Optional[ItemPriceDB]:
    """The most recent price for the item, else the same barcode, else the same name."""
    q = db.query(ItemPriceDB)
    order = (ItemPriceDB.bought_on.desc(), ItemPriceDB.id.desc())
    for cond in ((ItemPriceDB.item_id == item_id) if item_id else None,
                 (ItemPriceDB.barcode == barcode) if barcode else None,
                 (ItemPriceDB.name_key == name_key(name)) if name and name_key(name) else None):
        if cond is not None:
            hit = q.filter(cond).order_by(*order).first()
            if hit:
                return hit
    return None


BY_STORE_DAYS = 365
BY_STORE_MAX = 5


def by_store(db: Session, *, name: str, today: date,
             days: int = BY_STORE_DAYS, limit: int = BY_STORE_MAX) -> list[ItemPriceDB]:
    """What the household last paid for a thing at each store.

    Matched by name (plurals and case folded, as `last_price`), newest first per store, only the last `days`, at most
    `limit` stores, newest store first. A row with no store is left out: it cannot say where. Store names are
    compared without case or spaces, so "Trader Joe's" and "TRADER JOE'S " are one store; the newest spelling is kept.
    """
    key = name_key(name)
    if not key:
        return []
    since = date.fromordinal(today.toordinal() - days)
    rows = (db.query(ItemPriceDB)
            .filter(ItemPriceDB.name_key == key,
                    ItemPriceDB.store.isnot(None), ItemPriceDB.bought_on >= since)
            .order_by(ItemPriceDB.bought_on.desc(), ItemPriceDB.id.desc())
            .all())
    seen: set[str] = set()
    out: list[ItemPriceDB] = []
    for r in rows:
        k = " ".join((r.store or "").lower().split())
        if not k or k in seen:
            continue
        seen.add(k)
        out.append(r)
        if len(out) >= limit:
            break
    return out


def view(p: Optional[ItemPriceDB]) -> Optional[dict]:
    if not p:
        return None
    return {"unit_price_cents": p.unit_price_cents, "quantity": p.quantity, "line_total_cents": p.line_total_cents,
            "currency": p.currency, "store": p.store, "source": p.source, "bought_on": p.bought_on.isoformat()}
