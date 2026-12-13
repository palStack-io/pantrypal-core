"""
USDA FoodKeeper defaults for dates (research wave 4, PANTRYPAL_ROADMAP 5f "Dates, most accurate first").

A barcode or typed add gets NO date today. When the item's name clearly names a FoodKeeper product AND its pantry
category agrees, we offer "about" a date: the low end of FoodKeeper's range for where it is kept, labelled as an
estimate and always editable. Anything less certain gets no estimate: a wrong date is worse than none.

Data: `app/data/foodkeeper.json`, trimmed from FSIS FoodKeeper (CC0) by `scripts/build_foodkeeper.py`, which records the
source copy, data version and checksums in the file's `meta`.

Rules that live here (pure, testable on SQLite without the routes, like `app/expiry.py`):
- `estimate(name, category, location)`: a match, the range in days, or "package" (FoodKeeper says use the printed date).
- `opened(...)`: "Opened it" can only bring a date FORWARD (min of now-date and today + after-opening time).
- `frozen(...)`: "Moved to the freezer" sets today + freezer time, but never lengthens a use-by date that has passed.
"""
import json
import re
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).parent / "data" / "foodkeeper.json"

KINDS = ("best_before", "use_by")
SOURCES = ("printed", "estimate", "opened", "freezer", "typed")

# Our pantry categories -> FoodKeeper Category_IDs that may agree with them (see the Category sheet).
CATEGORY_MAP = {
    "bakery": {2, 4},
    "baking": {3},
    "beverages": {5},
    "canned goods": {6, 23},
    "condiments": {6},
    "dairy": {7},
    "frozen": {8},
    "meat & seafood": {10, 11, 12, 13, 14, 15, 16, 17, 20, 21, 22},
    "oils & vinegars": {3, 6, 23},          # 23 holds sesame, coconut, canola, avocado oil (2026-12-08)
    "pasta & grains": {9},
    "produce": {18, 19},
    "snacks": {2, 23},
    "spices": {3, 23},
    "deli": {25},
}

# Only the location words we know. Anything else (a garage shelf, "Kitchen") gets no estimate.
LOCATION_MAP = {
    "pantry": "pantry",
    "basement pantry": "pantry",
    "counter": "pantry",
    "cupboard": "pantry",
    "refrigerator": "fridge",
    "fridge": "fridge",
    "freezer": "freezer",
}

# Everyday names FoodKeeper splits into several products whose times differ, so the general rule finds a tie and
# offers nothing. Each maps to the product a plain item of that name is (reviewed by hand against the Product sheet);
# the category must still agree.
ALIASES = {
    "eggs": 21, "egg": 21,                                        # Eggs, in shell
    "chicken breast": 117, "chicken breasts": 117,                # Chicken parts, breast halves, boneless
    "chicken thigh": 118, "chicken thighs": 118, "chicken legs": 118,
    "cheddar": 3, "cheddar cheese": 3, "swiss cheese": 3,          # Cheese, hard
    "shredded cheese": 5,
    "rice": 338, "white rice": 338, "jasmine rice": 338, "basmati rice": 338, "wild rice": 338,
    "brown rice": 339,
    "bread": 195, "sandwich bread": 195, "white bread": 195, "wheat bread": 195, "whole wheat bread": 195,
    "sourdough bread": 195, "rolls": 195, "buns": 195, "bagels": 195,   # Commercial bread products (not homemade)
    "milk": 27, "whole milk": 27, "skim milk": 27, "2% milk": 27,  # Milk: FoodKeeper says use the package date
    # 2026-12-08: everyday foods that tied or never appeared by name (Ground Beef and Heavy Cream had no date and no tip).
    # Each is the product FoodKeeper itself names for that food. Left out on purpose, because FoodKeeper splits them on
    # something the name does not settle: heavy WHIPPING cream (mostly ultrapasteurized, product 11, not to be frozen),
    # coffee (beans or ground), peanut butter ("natural" is a neutral word, and natural keeps only in the fridge), maple syrup (glass or plastic), salsa (jarred or fresh), oatmeal (a category we do not map).
    "ground beef": 43, "hamburger": 43, "ground pork": 73, "ground lamb": 50, "ground veal": 59, "ground bison": 622,
    "ground turkey": 115, "ground chicken": 115,
    "heavy cream": 14, "light cream": 15, "half and half": 13,
    "bacon": 79,                                                   # raw; "fully cooked" and "uncured" are their own
    "onions": 294, "yellow onions": 294, "red onions": 294, "white onions": 294,
    "green onions": 295, "spring onions": 295, "scallions": 295,
    "spinach": 291, "baby spinach": 291,                           # Lettuce: leaf, spinach
    "lemons": 256, "limes": 256, "oranges": 256, "grapefruit": 256, "clementines": 256, "tangerines": 256,
    "quinoa": 425,                                                 # uncooked; "cooked quinoa" keeps its state word
    "tuna": 618, "canned tuna": 618,                               # category must be a canned/shelf one
    "olive oil": 227, "virgin olive oil": 227,                     # "extra" is a neutral word
    "vanilla extract": 530,
    "black pepper": 469,                                           # ground; cracked has its own row
    "italian seasoning": 233,                                      # Seasoning blends
}

# Words that make an item a different food from the plain product (hard boiled eggs keep 7 days, eggs in shell 3 to 5
# weeks). If the item's name has one, the matched product's own name, subtitle or category must have it too, or there
# is no estimate. Barcode names carry these often ("Kraft Shredded Mild Cheddar").
STATE_WORDS = {
    "cooked", "boiled", "hard", "shredded", "grated", "sliced", "liquid", "white", "yolk", "mashed", "leftover",
    "salad", "soup", "sauce", "dip", "spread", "smoked", "cured", "dried", "dry", "canned", "frozen", "fried", "roasted",
    "rotisserie", "marinated", "breaded", "stuffed", "powder", "powdered", "juice", "broth", "stock", "paste", "jerky",
    "chip", "nugget", "patty", "patties", "deli", "baked", "pickled", "seasoned", "opened", "thawed", "substitute",
}
# Words that do not change what the food is, dropped before an alias must equal the whole name ("Large Eggs 12 ct").
NEUTRAL_WORDS = {
    "organic", "large", "medium", "small", "jumbo", "extra", "fresh", "natural", "all", "free", "range", "cage",
    "pasture", "raised", "grade", "a", "aa", "dozen", "pack", "pk", "ct", "count", "family", "value", "size", "oz",
    "lb", "lbs", "g", "kg", "ml", "l", "fl", "boneless", "skinless", "raw", "plain", "the", "of",
}
_SIZE = re.compile(r"^\d+(?:[a-z]+)?$")

_WORD = re.compile(r"[a-z0-9]+")
# "Yams/sweet potatoes", "Ketchup, cocktail, or chili sauce", "Soy sauce or teriyaki sauce": each part is a name
_ALTS = re.compile(r"\s*/\s*|\s*,\s*(?:or\s+|and\s+)?|\s+or\s+|\s+and\s+")


def _words(text: str) -> list[str]:
    return _WORD.findall((text or "").lower())


@lru_cache(maxsize=1)
def products() -> list[dict]:
    return json.loads(DATA.read_text())["products"]


@lru_cache(maxsize=1)
def meta() -> dict:
    return json.loads(DATA.read_text())["meta"]


def place_of(location: str | None) -> str | None:
    return LOCATION_MAP.get((location or "").strip().lower())


def _contains(name_words: list[str], phrase_words: list[str]) -> bool:
    n = len(phrase_words)
    if not n:
        return False
    for i in range(len(name_words) - n + 1):
        if name_words[i:i + n] == phrase_words:
            return True
    # plural agreement on the last word only ("eggs" vs "egg", "thighs" vs "thigh")
    singular = [w[:-1] if w.endswith("s") and len(w) > 3 else w for w in name_words]
    pw = [w[:-1] if w.endswith("s") and len(w) > 3 else w for w in phrase_words]
    return any(singular[i:i + n] == pw for i in range(len(singular) - n + 1))


# Raw foods a shop also sells frozen (2026-12-08): fresh meat, poultry, fish, shellfish, fruit and vegetables. Not cured,
# cooked, canned or smoked rows: their freezer times are for a different food.
FROZEN_RAW_CATEGORIES = {10, 15, 18, 19, 20, 21}


def match(name: str, category: str | None) -> dict | None:
    """The FoodKeeper product an item name clearly is, or None.

    Confident means: the pantry category maps to FoodKeeper categories, AND the product's own name (all its words)
    appears in the item name, AND that product sits in one of those categories. A keyword hit alone is not enough
    ("chicken" is a keyword of a dozen products). Among matches the longest product name wins; a tie between products
    whose ranges differ is no match.

    The Frozen category first looks in FoodKeeper's own "purchased frozen" rows. With no match there, the raw food's row
    is used with "frozen" set aside, FREEZER TIME ONLY (`bought_frozen`): FoodKeeper's fridge and pantry times are for
    the fresh food, not for something thawed ("Frozen Blueberries", "Ground Turkey" filed under Frozen).
    """
    key = (category or "").strip().lower()
    cats = CATEGORY_MAP.get(key)
    if not cats:
        return None
    found = _match(_words(name), cats)
    if found or key != "frozen":
        return found
    raw = _match([w for w in _words(name) if w != "frozen"], FROZEN_RAW_CATEGORIES)
    return bought_frozen(raw) if raw else None


def bought_frozen(p: dict | None) -> dict | None:
    """A raw food's row as it applies to the same food bought frozen: its freezer time only."""
    if not p or p["cat"] not in FROZEN_RAW_CATEGORIES:
        return p
    return {**p, "pantry": None, "fridge": None}


def _match(words: list[str], cats: set[int]) -> dict | None:
    core = [w for w in words if w not in NEUTRAL_WORDS and not _SIZE.match(w)]
    alias = None
    for phrase, pid in ALIASES.items():
        pw = _words(phrase)
        if _contains(core, pw) and len(core) == len(pw) and (alias is None or len(pw) > alias[0]):
            alias = (len(pw), pid, set(pw))
    best, best_len, tied = None, 0, False
    for p in products():
        if p["cat"] not in cats:
            continue
        # a list of names: the longest one that appears counts
        hits = [len(_words(alt)) for alt in _ALTS.split(p["name"]) if _contains(words, _words(alt))]
        if not hits:
            continue
        score = max(hits)
        if score > best_len:
            best, best_len, tied = p, score, False
        elif score == best_len and best is not None and _span_key(p) != _span_key(best):
            tied = True
    found, own_words = (None if tied else best), set()
    if alias and alias[0] >= best_len:
        p = by_id(alias[1])
        if p and p["cat"] in cats:
            found, own_words = p, alias[2]      # an alias's own words ("white bread") are not state words
    return found if found and _same_state([w for w in words if w not in own_words], found) else None


_FROZEN_CATEGORY = 8      # "Food Purchased Frozen": the category itself says frozen


def _stem(w: str) -> str:
    return w[:-1] if w.endswith("s") and len(w) > 3 else w


def _same_state(words: list[str], p: dict) -> bool:
    """Every state word in the item's name is in the product's own name, subtitle (or, for frozen food, category)."""
    own = {_stem(w) for w in _words(f'{p["name"]} {p.get("sub") or ""}')}
    if p["cat"] == _FROZEN_CATEGORY:
        own.add("frozen")
    return all(_stem(w) in own for w in words if _stem(w) in STATE_WORDS or w in STATE_WORDS)


def _span_key(p: dict):
    return (p.get("pantry"), p.get("fridge"), p.get("freezer"))


def estimate(name: str, category: str | None, location: str | None) -> dict | None:
    """What to offer for a new item, or None.

    {"product": {...}, "place": "fridge", "days": [7, 14]}   offer today + 7 ("about"), show "1 to 2 weeks"
    {"product": {...}, "place": "fridge", "package": True}   FoodKeeper says "use the date on the package": ask for it
    """
    place = place_of(location)
    if not place:
        return None
    p = match(name, category)
    if not p:
        return None
    span = p.get(place)
    if span == "package":
        return {"product": _public(p), "place": place, "package": True}
    if not isinstance(span, list):
        return None
    return {"product": _public(p), "place": place, "days": span}


def estimated_date(est: dict | None, today: date) -> date | None:
    if not est or "days" not in est:
        return None
    return today + timedelta(days=est["days"][0])


def _public(p: dict) -> dict:
    return {"id": p["id"], "name": p["name"], "sub": p.get("sub"), "name_es": p.get("name_es"),
            "sub_es": p.get("sub_es")}


def opened_days(p: dict | None, place: str | None) -> tuple[int | None, str | None]:
    """(FoodKeeper's longest after-opening time, where that time applies: "pantry" or "fridge").

    A pantry item whose only after-opening time is FoodKeeper's REFRIGERATE row (ketchup, mayonnaise) gets that time
    with "fridge", so the app can say "keep it in the fridge" rather than promise it lasts in the cupboard.
    """
    if not p:
        return None, None
    order = (("fridge_opened", "fridge"), ("pantry_opened", "pantry")) if place != "pantry" \
        else (("pantry_opened", "pantry"), ("fridge_opened", "fridge"))
    for key, where in order:
        span = p.get(key)
        if isinstance(span, list):
            return span[1], where
    return None, None


def opened(current: date | None, days: int | None, today: date) -> date | None:
    """The date after "Opened it". Only ever earlier: never later than the date it had."""
    if days is None:
        return current
    after = today + timedelta(days=days)
    return after if current is None or after < current else current


def frozen(current: date | None, kind: str | None, freezer_span, today: date) -> tuple[date | None, str | None]:
    """(new date, refusal) after "Moved to the freezer".

    Freezing keeps food safe; FoodKeeper's freezer times are for quality, so the new date is today + the low end.
    FoodKeeper "Not Recommended" refuses ("no"). A date that has already passed is never lengthened unless the person
    said it is a best-before date: freezing does not make expired food safe ("past_use_by", or "past_date" when the
    kind is unknown, as with most estimates).
    """
    if freezer_span == "no":
        return current, "not_recommended"
    if current is not None and current < today and kind != "best_before":
        return current, "past_use_by" if kind == "use_by" else "past_date"
    if isinstance(freezer_span, list):
        return today + timedelta(days=freezer_span[0]), None
    return current, None


def by_id(pid: int | None) -> dict | None:
    if pid is None:
        return None
    for p in products():
        if p["id"] == pid:
            return p
    return None


# ── Research wave 5: the rough fallback by category ─────────────────────────────────────────────────────────────
# When no product matches, a span for the item's CATEGORY in that place: the median low end and median high end of the
# FoodKeeper products in the categories `CATEGORY_MAP` lists. Labelled "rough" on every client and never used for a
# use-by item (the caller's rule). Never for raw meat, seafood or deli: a rough guess there is a food-safety risk
# (a ruling in the wave 5 plan's ledger), so those keep "No date yet".
ROUGH_EXCLUDED = {"meat & seafood", "deli"}
# Conservative on purpose: the 25th percentile of the products' low ends (so most foods in the category keep at least
# that long), only from ROUGH_MIN_PRODUCTS products, and only when that is ROUGH_MAX_DAYS or less. A rough guess helps
# with perishables; a long-life span from a mixed category (dairy kept in a pantry is shelf-stable dairy) would be
# badly wrong for the carton of milk someone shelved there, so it is not offered at all.
ROUGH_MIN_PRODUCTS = 5
# The rough span keeps the categories it was measured with: adding shelf-stable category 23 to oils (for sesame and
# coconut oil matches, 2026-12-08) would lengthen the rough fridge guess for an unmatched oil or vinegar from 7 to 30.
ROUGH_CATEGORY_MAP = {**CATEGORY_MAP, "oils & vinegars": {3, 6}}
ROUGH_MAX_DAYS = 30


def _quantile(xs: list[int], q: float) -> int:
    s = sorted(xs)
    return s[min(len(s) - 1, int(q * (len(s) - 1)))]


@lru_cache(maxsize=64)
def _category_span(category: str, place: str) -> tuple[int, int] | None:
    cats = ROUGH_CATEGORY_MAP.get(category)
    if not cats:
        return None
    lows = [p[place][0] for p in products() if p.get("cat") in cats and isinstance(p.get(place), list)]
    if len(lows) < ROUGH_MIN_PRODUCTS:
        return None
    lo, hi = _quantile(lows, 0.25), _quantile(lows, 0.5)
    if hi > ROUGH_MAX_DAYS:
        hi = ROUGH_MAX_DAYS
    if lo > ROUGH_MAX_DAYS:
        return None
    return lo, max(lo, hi)


def category_estimate(category: str | None, location: str | None) -> dict | None:
    """{"days": [lo, hi], "place", "rough": True} for a category in a known place, or None."""
    cat = (category or "").strip().lower()
    place = place_of(location)
    if not cat or not place or cat in ROUGH_EXCLUDED:
        return None
    span = _category_span(cat, place)
    if not span:
        return None
    return {"days": list(span), "place": place, "rough": True}
