"""Store aisles for the shopping list (ported from pantrypal_premium 6d1214c). Pure apart from the shipped data file.

Every item lands in an aisle with no setup: a short list of name rules first (whole words, first match), then the
item's own category when it is a real one, then the keyword categoriser every new item already goes through.
A person's choice always wins over this guess (see routes/shopping_stores.py and the memory table).
"""
import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional

from app.categorize import auto_categorize

_DATA = Path(__file__).parent / "data" / "aisles.json"
OTHER = "other"


@lru_cache(maxsize=1)
def _data() -> dict:
    return json.loads(_DATA.read_text())


def aisle_keys() -> List[str]:
    """Every aisle, in the default walking order."""
    return [a["key"] for a in _data()["aisles"]]


@lru_cache(maxsize=1)
def _by_category() -> Dict[str, str]:
    return {c: a["key"] for a in _data()["aisles"] for c in a["categories"]}


@lru_cache(maxsize=1)
def _rules() -> List[tuple]:
    return [(re.compile(r"\b" + re.escape(word) + r"\b"), key) for word, key in _data()["name_rules"]]


def is_aisle(key: Optional[str]) -> bool:
    return bool(key) and key in aisle_keys()


def guess_aisle(name: str, category: Optional[str] = None) -> str:
    """The aisle an item is most likely in. Never empty: an item nothing recognises is "other"."""
    low = (name or "").lower()
    for rx, key in _rules():
        if rx.search(low):
            return key
    cats = _by_category()
    if category and category != "Uncategorized" and category in cats:
        return cats[category]
    return cats.get(auto_categorize(low), OTHER)


def store_order(saved: Optional[str]) -> List[str]:
    """A store's aisle order: the saved list (unknown keys dropped), then any aisle it does not mention, in the
    default order, so a newly added aisle never disappears from a store that saved its order before."""
    try:
        mine = [k for k in json.loads(saved) if is_aisle(k)] if saved else []
    except (ValueError, TypeError):
        mine = []
    seen = set()
    order = [k for k in mine if not (k in seen or seen.add(k))]
    return order + [k for k in aisle_keys() if k not in seen]
