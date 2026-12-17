"""Which pantry picture an item shows (2026-11-29, the inventory card redesign).

Pure and computed on every read (never stored), so a catalogue fix reaches existing items at once.

Rules, in order:
1. The item's FoodKeeper id, when it has one (an estimate already matched it to a product).
2. Otherwise the longest whole-word phrase from the catalogue (names, their "a, b or c" parts, FoodKeeper keywords and
   the Spanish names) found in the item name. Whole words only, so "butternut squash" is not butter and "eggplant" is
   not eggs; the longest phrase wins, so "chicken salad" is not chicken and "peanut butter" is not butter.
3. A tie in length goes to the phrase that ends later in the name (English puts the head noun last: "milk chocolate"
   is chocolate, "chocolate milk" is milk).

A wrong picture is worse than none: no match returns None and the client draws the category icon.
"""
from __future__ import annotations

import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).parent / "data" / "pantry_pictures.json"

_WORD = re.compile(r"[a-z0-9]+")
# "Yams/sweet potatoes", "Ketchup, cocktail, or chili sauce", "Shrimp, crayfish": each part is a name of its own.
_ALTS = re.compile(r"\s*/\s*|\s*,\s*(?:or\s+|and\s+)?|\s+or\s+|\s+and\s+")
# Glue words only. State words ("cooked", "frozen") stay: "Cooked rice" must not claim plain "rice".
_STOP = {"the", "a", "an", "of", "with", "in", "de", "la", "el", "y", "con", "los", "las", "del", "en"}


def _fold(text: str) -> str:
    """Lower case, accents off: "Plátano" and "platano" are the same word."""
    s = unicodedata.normalize("NFKD", text or "")
    return "".join(c for c in s if not unicodedata.combining(c)).lower()


def _words(text: str) -> list[str]:
    return _WORD.findall(_fold(text))


# An amount is not part of the food: "Ground beef 80/20" and "Ground beef 1 lb" both end on "beef".
_UNITS = {"lb", "lbs", "oz", "g", "kg", "ml", "l", "ct", "pk"}


def _food_words(name: str | None) -> list[str]:
    return [w for w in _words(name or "") if w not in _STOP and w not in _UNITS and not w.isdigit()]


def _singular(w: str) -> str:
    if len(w) > 4 and w.endswith("ies"):
        return w[:-3] + "y"
    # "potatoes", "peaches", "radishes", "boxes" lose "es"; "cheeses" and "quiches" only lose "s"
    if len(w) > 4 and w.endswith(("oes", "ches", "shes", "sses", "xes", "zes")) and w != "quiches":
        return w[:-2]
    if len(w) > 3 and w.endswith("s") and not w.endswith("ss"):
        return w[:-1]
    return w


def _find(name_words: list[str], phrase: list[str]) -> int:
    """End position (exclusive) of the last whole-word occurrence of `phrase`, or -1. Plurals agree."""
    n = len(phrase)
    if not n or n > len(name_words):
        return -1
    a = [_singular(w) for w in name_words]
    b = [_singular(w) for w in phrase]
    end = -1
    for i in range(len(a) - n + 1):
        if a[i:i + n] == b:
            end = i + n
    return end


@lru_cache(maxsize=1)
def catalog() -> dict:
    return json.loads(DATA.read_text())


# Container and cut words FoodKeeper lists as keywords: they name a package or a cut, not a food.
_WEAK_KEYWORDS = {"box", "boxes", "pouch", "pouches", "can", "cans", "jar", "jars", "bottle", "bottles", "bag", "bags",
                  "bone", "bone-in", "half", "halves", "whole", "piece", "pieces", "slice", "slices", "package"}
# Everyday names FoodKeeper does not list (checked against the demo's 96 items).
ALIASES = {
    # Everyday names FoodKeeper does not list, checked against the demo's 96 items (2026-11-29). FoodKeeper's own
    # keyword lists are NOT used: they put "lemon" on chiffon pies and "spinach" on canned goods.
    "chicken_parts": ["chicken thigh", "chicken drumstick", "chicken wing", "chicken leg"],
    "chicken_breast": ["chicken breast"],
    "chicken_nuggets_patties": ["chicken tenders", "chicken nuggets", "chicken strips"],
    "beef": ["steak", "beef steak"],
    "ground_beef": ["ground beef", "minced beef", "beef mince", "hamburger meat"],
    "ground_pork": ["ground pork", "minced pork", "pork mince"],
    "ground_lamb": ["ground lamb", "minced lamb", "lamb mince"],
    "ground_turkey_or_chicken": ["ground turkey", "ground chicken", "turkey mince", "chicken mince", "minced turkey",
                                 "minced chicken"],
    "burger_patties": ["burger patties", "beef patties", "hamburger patties", "beef burgers"],
    "hot_dog_buns": ["hot dog buns", "hot dog rolls"],
    "tuna_steak": ["tuna steak", "ahi tuna"],
    "fish_sauce": ["fish sauce"],
    "egg_substitutes": ["egg whites", "liquid egg whites"],
    "chicken_broth_stock_consomm": ["chicken stock", "chicken broth"],
    "bananas": ["banana"],
    "milk": ["whole milk", "skim milk", "leche"],
    "eggs": ["egg", "huevos"],
    "cheese": ["cheddar", "cheddar cheese", "swiss cheese", "queso"],
    "parmesan": ["parmesan", "parmesan cheese", "parmigiano reggiano"],
    "mozzarella": ["mozzarella", "mozzarella cheese", "fresh mozzarella"],
    "citrus_fruit": ["orange", "oranges", "grapefruit"],  # lemons have their own picture since v2, limes since v3
    "greens": ["spinach", "collard greens", "chard"],
    "corn_on_the_cob": ["corn", "sweet corn", "maiz"],
    "beans": ["beans", "dried beans", "pinto beans", "cannellini beans", "navy beans", "white beans", "butter beans"],
    "black_beans": ["black beans"],
    "kidney_beans": ["kidney beans", "red beans"],
    "chickpeas": ["chickpeas", "garbanzo beans", "garbanzos", "garbanzo"],
    "green_beans": ["green beans", "string beans", "french beans"],
    "baked_beans": ["baked beans"],
    "coffee": ["coffee beans"],
    "peas": ["peas", "green peas"],
    "rice": ["jasmine rice", "basmati rice", "brown rice", "white rice", "arroz"],
    "pasta": ["penne", "fusilli", "macaroni", "rigatoni", "noodles"],
    "spaghetti": ["spaghetti", "linguine", "angel hair", "spaghettini"],
    "oats": ["oatmeal", "rolled oats"],
    "hot_sauce": ["sriracha", "tabasco"],
    "spice_spices": ["mixed spices", "spice mix"],
    "red_pepper_flakes": ["chili flakes", "crushed red pepper", "chilli flakes"],
    "smoked_paprika": ["pimenton", "pimentón"],
    "spaghetti_sauce": ["pasta sauce", "marinara", "marinara sauce"],
    "potato_chips": ["chips", "crisps"],
    "tortilla_chips": ["tortilla chips", "corn chips", "totopos", "nacho chips"],
    "chocolate": ["chocolate chips", "cocoa nibs"],
    "oils": ["vegetable oil", "olive oil", "extra virgin olive oil", "sunflower oil"],
    "vinegar": ["apple cider vinegar", "white vinegar", "rice vinegar", "red wine vinegar"],
    "breadcrumbs": ["bread crumbs", "panko"],
    "bread": ["sandwich bread", "loaf"],
    "seasoning_blends": ["herbes de provence", "taco seasoning"],
    "pure_vanilla_extract": ["vanilla extract"],
    "canned_tomatoes": ["canned tomatoes", "tinned tomatoes", "crushed tomatoes", "diced tomatoes", "chopped tomatoes",
                        "peeled tomatoes"],
    "dried_cranberries": ["dried cranberries", "craisins"],
    # team review 2026-12-17: canned and frozen vegetables shared the plain "vegetables" picture
    "canned_vegetables": ["canned vegetables", "canned mixed vegetables", "canned assorted vegetables",
                          "tinned vegetables", "tinned mixed vegetables"],
    "frozen_mixed_vegetables": ["frozen mixed vegetables", "frozen vegetables", "frozen vegetable mix",
                                "frozen vegetables mix", "mixed vegetables", "frozen veg"],
    # made from a food, but not that food
    "cornstarch": ["potato starch"],
    "tomato_sauce": ["tomato puree", "passata"],
    "fatty_fish": ["salmon", "smoked salmon", "mackerel", "trout"],
}


@lru_cache(maxsize=1)
def _index() -> tuple[dict[int, str], list[tuple[tuple[str, ...], str]]]:
    by_fk: dict[int, str] = {}
    phrases: dict[tuple[str, ...], str] = {}
    items = catalog()["items"]

    def claim(text: str, key: str) -> None:
        w = tuple(x for x in _words(text) if x not in _STOP)
        if w and all(x in _WEAK_KEYWORDS or _singular(x) in _WEAK_KEYWORDS for x in w):
            return  # "boxes" alone names a package, not a food
        if w and w not in phrases:
            phrases[w] = key

    # The reviewed everyday names first, then every item's own names (English parts, then Spanish).
    for key, names in ALIASES.items():
        for n in names:
            claim(n, key)
    for item in items:
        for fid in item.get("foodkeeper_ids", []):
            by_fk.setdefault(fid, item["key"])
        for p in _ALTS.split(item["name"]):
            claim(p, item["key"])
    for item in items:
        for p in _ALTS.split(item.get("name_es") or ""):
            claim(p, item["key"])

    return by_fk, sorted(phrases.items(), key=lambda kv: -len(kv[0]))


def picture_key(name: str | None, foodkeeper_id: int | None = None) -> str | None:
    key = _match(name, foodkeeper_id)
    return None if key in set(catalog().get("withheld", [])) else key


def _match(name: str | None, foodkeeper_id: int | None) -> str | None:
    by_fk, phrases = _index()
    words = _food_words(name)
    exact = dict(phrases).get(tuple(words)) if words else None
    if exact:
        return exact  # the whole name is a known name: "Salsa" is salsa even if an estimate filed it under dips
    if foodkeeper_id is not None and foodkeeper_id in by_fk:
        fk_key = by_fk[foodkeeper_id]
        if fk_key not in _GROUP_KEYS:
            return fk_key
        # a FoodKeeper row shared by several foods (256 = lemons, limes, oranges...) must not hide a food with its own
        # picture: "Organic Lemons" with id 256 is the lemon (2026-12-14), "Clementines" stays citrus
        named = _best_phrase(words)
        return named[0] if named and named[1] and named[0] != fk_key else fk_key
    if not words:
        return None
    named = _best_phrase(words)
    return named[0] if named else None


# Catalogue keys that stand for a FoodKeeper row covering several foods; a name match to one of those foods wins.
_GROUP_KEYS = {"citrus_fruit", "beef", "pork", "lamb", "chicken_parts", "beans", "beans_and_peas", "cheese", "pasta", "tomatoes",
               "fish", "cranberries", "canned_goods", "fatty_fish", "tuna"}


def _best_phrase(words: list[str]) -> tuple[str, bool] | None:
    """The best name match in the words and whether it ends on the head noun; None when nothing matches."""
    _, phrases = _index()
    best: tuple[int, int, int, int] | None = None  # (ends on the head noun, phrase words, end position, letters)
    best_key = None
    for phrase, key in phrases:
        end = _find(words, list(phrase))
        if end < 0:
            continue
        score = (int(end == len(words)), len(phrase), end, sum(map(len, phrase)))
        if best is None or score > best:
            best, best_key = score, key
    return (best_key, bool(best[0])) if best_key and best else None
