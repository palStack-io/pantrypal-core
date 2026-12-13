"""
Keep it longer (2026-12-08): storage tips for an item, for the Expiring soon cards and for the Make food last page.

Data: `app/data/tips.json`. Every tip rests on a page that was read; `source.quote` is the sentence it rests on and
stays here (clients get the source's name and link). Rules, pure and testable without the routes:

- `for_item(name, product)`: the tips for one food, at most `MAX_PER_ITEM`, in file order. A tip applies when its
  FoodKeeper ids include the item's product, or one of its `foods` phrases is in the item's name (whole words, plurals
  allowed), and none of its `not` words is (bread crumbs are not bread).
- `freeze_line(...)`: what freezing would do, with the SAME rules as the Moved to the freezer button
  (`item_dates.product_for` + `foodkeeper.frozen`), so "keeps about N days" is the date a tap sets and the line is
  hidden whenever the button would be refused.
- `quick(...)`: the one line for an Expiring soon card: freeze, "doesn't freeze well", the first tip, or nothing.
"""
import json
from datetime import date
from functools import lru_cache
from pathlib import Path

from app import foodkeeper as FK

DATA = Path(__file__).parent / "data" / "tips.json"

PLACES = ("fridge", "freezer", "counter", "pantry")
KINDS = ("general", "produce", "dairy", "eggs", "bakery", "leftovers", "pantry", "dates")
MAX_PER_ITEM = 3


@lru_cache(maxsize=1)
def all_tips() -> list[dict]:
    return json.loads(DATA.read_text())["tips"]


def public(t: dict) -> dict:
    """What a client sees: never the quote (a record for us, not copy)."""
    return {"id": t["id"], "place": t["place"], "kind": t["kind"], "title": t["title"], "body": t["body"],
            "source": {"name": t["source"]["name"], "url": t["source"]["url"]}}


def _stem(w: str) -> str:
    if w.endswith("ies") and len(w) > 4:
        return w[:-3] + "y"           # berries -> berry, cherries -> cherry
    if w.endswith("oes") and len(w) > 4:
        return w[:-2]                 # potatoes -> potato, tomatoes -> tomato
    return w[:-1] if w.endswith("s") and len(w) > 3 else w


def _has(words: list[str], phrase: str) -> bool:
    pw = [_stem(w) for w in FK._words(phrase)]
    stems = [_stem(w) for w in words]
    n = len(pw)
    return n > 0 and any(stems[i:i + n] == pw for i in range(len(stems) - n + 1))


def applies(t: dict, name: str, product: dict | None) -> bool:
    words = FK._words(name)
    if any(_has(words, w) for w in t.get("not", [])):
        return False
    if product and product["id"] in t.get("fk", []):
        return True
    return any(_has(words, f) for f in t.get("foods", []))


def for_item(name: str, product: dict | None) -> list[dict]:
    return [t for t in all_tips() if applies(t, name or "", product)][:MAX_PER_ITEM]


def storage(product: dict | None) -> dict | None:
    """FoodKeeper's times for where it is kept: [low, high] days, "no" (not recommended), "package" or None."""
    if not product:
        return None
    return {k: product.get(k) for k in ("pantry", "fridge", "freezer")}


def freeze_line(location: str | None, expiry: date | None, kind: str | None, product: dict | None,
                today: date) -> dict | None:
    """{"days": n} when a tap on Moved to the freezer would set today + n; {"no": True} when FoodKeeper says freezing is
    not recommended; None otherwise (already in the freezer, a passed date the button refuses, no freezer time)."""
    if FK.place_of(location) == "freezer" or not product:
        return None
    span = product.get("freezer")
    new, refusal = FK.frozen(expiry, kind, span, today)
    if refusal == "not_recommended":
        return {"no": True}
    if refusal or not isinstance(span, list):
        return None
    return {"days": (new - today).days}


def quick(name: str, location: str | None, expiry: date | None, kind: str | None, product: dict | None,
          today: date) -> dict | None:
    """The Expiring soon line: freezing first when it adds time, then "doesn't freeze well", then the first tip."""
    tips = for_item(name, product)
    fz = freeze_line(location, expiry, kind, product, today)
    if fz and "days" in fz:
        return {"kind": "freeze", "days": fz["days"]}
    if fz and fz.get("no"):
        return {"kind": "no_freeze"}
    if tips:
        return {"kind": "tip", "tip": public(tips[0])}
    return None
