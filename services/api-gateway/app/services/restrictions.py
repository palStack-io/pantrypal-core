"""
Whose dietary restrictions apply when the household plans meals (ported from pantrypal_premium 6d1214c).

*** ALLERGENS ARE A SAFETY MATTER; DIETARY CHOICES ARE A PREFERENCE. ***
They are therefore resolved differently, and that asymmetry is the whole point
of this module.

Cooking preferences are stored per USER (`user_cooking_preferences`), but a
meal plan is for the HOUSEHOLD, and a household has several people in it.
Reading only the preferences of whoever happened to ask for suggestions means a
housemate's nut allergy silently disappears the moment someone else plans the
week. That is the failure this exists to prevent.

  allergens  — the UNION across every active user of this install (Core is one
               household). Nobody should be offered a recipe containing
               something that would put a housemate in hospital, whoever is
               holding the phone.
  dietary    — the acting user's own list. "Vegetarian" and "keto" are
               preferences about what you want to eat, not hazards. Unioning
               them means one keto member makes every household recipe keto,
               which is a worse product than letting each person ask for what
               they want.
  cuisines / skill / time — personal throughout, same reasoning as dietary.

A pure function over already-loaded rows, deliberately: the callers differ
(one has a Session, one has an HTTP response to build) and this way the rule
itself is testable without a database.
"""
from typing import Any, Iterable, Optional


def _clean(values: Optional[Iterable[Any]]) -> list[str]:
    """Normalise one stored JSON list. Tolerates null, junk and stray casing."""
    if not values:
        return []
    out = []
    for v in values:
        if not isinstance(v, str):
            continue
        s = v.strip().lower()
        if s:
            out.append(s)
    return out


def effective_restrictions(
    member_prefs: Iterable[dict],
    acting_user_id: Optional[str],
) -> dict:
    """Resolve the restrictions that apply to one request.

    `member_prefs` is one dict per household member:
        {"user_id": str, "display_name": str | None,
         "dietary": list | None, "allergens": list | None,
         "cuisines": list | None, "skill_level": str | None,
         "max_cook_time": int | None}

    Members with no preferences row are simply absent, or present with nulls;
    both are fine.

    Returns:
        dietary            the acting user's list
        allergens          the union across everyone, sorted for a stable UI
        allergen_sources   {allergen: [display names who declared it]} — so the
                           client can explain why "no shellfish" appeared when
                           the person generating never asked for it
        household_only     allergens that came from someone OTHER than the
                           acting user; the set worth calling out in the UI
        cuisines / skill_level / max_cook_time   the acting user's
    """
    rows = list(member_prefs or [])

    mine = next((r for r in rows if r.get("user_id") and r.get("user_id") == acting_user_id), None)

    allergens: set[str] = set()
    sources: dict[str, list[str]] = {}
    for r in rows:
        who = (r.get("display_name") or "").strip() or "a housemate"
        for a in _clean(r.get("allergens")):
            allergens.add(a)
            if who not in sources.setdefault(a, []):
                sources[a].append(who)

    my_allergens = set(_clean((mine or {}).get("allergens")))

    return {
        "dietary": _clean((mine or {}).get("dietary")),
        "allergens": sorted(allergens),
        "allergen_sources": {k: sources[k] for k in sorted(sources)},
        "household_only": sorted(allergens - my_allergens),
        "cuisines": _clean((mine or {}).get("cuisines")),
        "skill_level": (mine or {}).get("skill_level"),
        "max_cook_time": (mine or {}).get("max_cook_time"),
    }


def load_member_prefs(db) -> list[dict]:
    """One preferences row per ACTIVE user of the install (Core is one household).

    A LEFT JOIN, not an inner one: someone who never opened the cooking settings still appears, or "union across
    everyone" quietly means "union across everyone who filled in a form".
    """
    from ..models import User, UserCookingPreferences

    rows = (
        db.query(User, UserCookingPreferences)
        .outerjoin(UserCookingPreferences, UserCookingPreferences.user_id == User.id)
        .filter(User.is_active.is_(True))
        .all()
    )
    return [{
        "user_id": user.id,
        "display_name": getattr(user, "full_name", None) or getattr(user, "username", None),
        "dietary": getattr(prefs, "dietary", None) if prefs else None,
        "allergens": getattr(prefs, "allergens", None) if prefs else None,
        "cuisines": getattr(prefs, "cuisines", None) if prefs else None,
        "skill_level": getattr(prefs, "skill_level", None) if prefs else None,
        "max_cook_time": getattr(prefs, "max_cook_time", None) if prefs else None,
    } for user, prefs in rows]


def restrictions_for(db, acting_user_id: Optional[str]) -> dict:
    """The one call sites use: allergens from everyone, the rest the acting user's own."""
    return effective_restrictions(load_member_prefs(db), acting_user_id)


# Keyword checks over a recipe's ingredients (moved here from hosted's services/recipe_discovery.py, which Core does
# not have). Allergens are a hard filter, dietary a best-effort one; deliberately conservative lists, erring toward
# leaving out a borderline recipe rather than missing an allergen. Not authoritative allergen safety.
ALLERGEN_KEYWORDS = {
    "nuts": ["peanut", "almond", "walnut", "cashew", "pecan", "pistachio", "hazelnut", "macadamia", "tree nut"],
    "peanuts": ["peanut"],
    "tree nuts": ["almond", "walnut", "cashew", "pecan", "pistachio", "hazelnut", "macadamia"],
    "dairy": ["milk", "cheese", "butter", "cream", "yogurt", "yoghurt", "whey", "casein"],
    "gluten": ["wheat", "flour", "barley", "rye", "gluten", "bread", "pasta", "noodle"],
    "wheat": ["wheat", "flour", "bread", "pasta", "noodle", "couscous", "semolina", "bulgur", "seitan"],
    "shellfish": ["shrimp", "crab", "lobster", "prawn", "clam", "mussel", "oyster", "scallop"],
    "eggs": ["egg"],
    "soy": ["soy", "tofu", "edamame", "tempeh"],
    "fish": ["salmon", "tuna", "cod", "tilapia", "anchovy", "fish sauce"],
}

DIETARY_EXCLUDED_KEYWORDS = {
    "vegetarian": ["chicken", "beef", "pork", "bacon", "sausage", "turkey", "lamb", "veal",
                   "fish", "shrimp", "salmon", "tuna", "meat", "gelatin", "anchovy"],
    "vegan": ["chicken", "beef", "pork", "bacon", "sausage", "turkey", "lamb", "veal",
              "fish", "shrimp", "salmon", "tuna", "meat", "gelatin", "anchovy",
              "milk", "cheese", "butter", "cream", "yogurt", "yoghurt", "egg", "honey", "whey"],
    "pescatarian": ["chicken", "beef", "pork", "bacon", "sausage", "turkey", "lamb", "veal"],
    "gluten-free": ["wheat", "flour", "barley", "rye", "pasta", "noodle", "bread", "soy sauce"],
    "dairy-free": ["milk", "cheese", "butter", "cream", "yogurt", "yoghurt", "whey"],
}


def _ingredient_text(ingredients: list) -> str:
    """Flatten a recipe's ingredient list (structured dicts or plain strings)
    into one lowercase blob for keyword matching."""
    parts = []
    for ing in ingredients or []:
        if isinstance(ing, str):
            parts.append(ing)
        elif isinstance(ing, dict):
            parts.append(" ".join(str(ing.get(k, "")) for k in ("item", "name", "note", "notes")))
    return " ".join(parts).lower()


def restriction_warnings(ingredients: list, dietary, allergens) -> list:
    """Structured, advisory restriction warnings for a recipe — does NOT drop.
    Returns [{"type": "allergen"|"dietary", "restriction": <name>, "matched":
    <keyword>}], at most one per restriction. Keyword-based and fails open: no
    parseable ingredient text -> no warnings. Not authoritative allergen safety."""
    text = _ingredient_text(ingredients)
    warnings: list = []
    if not text:
        return warnings
    for allergen in (allergens or []):
        for kw in ALLERGEN_KEYWORDS.get(allergen.lower(), [allergen.lower()]):
            if kw in text:
                warnings.append({"type": "allergen", "restriction": allergen, "matched": kw})
                break
    for diet in (dietary or []):
        for kw in DIETARY_EXCLUDED_KEYWORDS.get(diet.lower(), []):
            if kw in text:
                warnings.append({"type": "dietary", "restriction": diet, "matched": kw})
                break
    return warnings
