"""
Meal plan suggestions: rank the household's EXISTING recipes into candidate plans
that use up what is about to expire (ported from pantrypal_premium 6d1214c).

Pure functions over plain dicts. No database, no network, and NO model of any kind:
anything a plan cannot fill is returned as a gap, for the person to fill with a
recipe of their own.

INPUTS
  recipes   [{id, name, ingredients, normalized_names, total_time, cuisine,
              tags, category, servings}]
  expiring  [{name, normalized, expires_on: date}]   (already limited to the
            "expiring soon" window by the caller, using the matcher's own
            definition so this never disagrees with the Recipes tab)
  violates  callable(recipe) -> bool. INJECTED so this module has no import on
            the allergen keyword tables and stays testable. The caller passes the
            household-wide restriction check (see services/restrictions.py): the
            allergen UNION across everyone plus the acting user's dietary list.

A recipe that violates is EXCLUDED here, not flagged, because a plan is a set of
commitments: a flagged allergen hit inside a "use this plan" button is a trap.
The keyword check behind `violates` is the same best-effort one the rest of the
product uses (fails open on unparseable ingredient text); it is not authoritative
allergen safety and the UI must not claim it is.
"""
from datetime import date, timedelta
from typing import Callable, Iterable, Optional

SLOT_ORDER = ("breakfast", "lunch", "dinner", "snack")

STRATEGIES = (
    ("use_it_up", "Use it up first"),
    ("balanced", "Balanced"),
    ("quick", "Quick weeknights"),
)

QUICK_MINUTES = 30
_MEAL_TYPES = {"breakfast", "lunch", "dinner", "snack"}
_MAIN_WORDS = {"main", "main course", "entree", "entrée"}


def _head(name: str) -> str:
    parts = (name or "").split()
    return parts[-1] if parts else ""


def item_matches(item_norm: str, recipe_name_norm: str) -> bool:
    """Does an expiring pantry item satisfy a recipe's normalized ingredient?
    Equal, or the same head noun ("baby spinach" ~ "spinach")."""
    if not item_norm or not recipe_name_norm:
        return False
    if item_norm == recipe_name_norm:
        return True
    h = _head(item_norm)
    return len(h) >= 3 and h == _head(recipe_name_norm)


def recipe_hits(recipe: dict, expiring: Iterable[dict], on: date) -> list:
    """Expiring items this recipe would use if cooked on `on`. An item that
    expires before `on` is already gone, so it does not count."""
    names = recipe.get("normalized_names") or []
    hits = []
    for item in expiring:
        if item["expires_on"] < on:
            continue
        if any(item_matches(item["normalized"], n) for n in names):
            hits.append(item)
    return hits


def fits_slot(recipe: dict, slot: str) -> bool:
    """Respect an explicit meal type when the recipe has one; otherwise treat an
    untyped recipe as a lunch/dinner dish (never breakfast or a snack)."""
    labels = {
        str(x).strip().lower()
        for x in list(recipe.get("tags") or []) + list(recipe.get("category") or [])
        if isinstance(x, str)
    }
    typed = labels & _MEAL_TYPES
    if labels & _MAIN_WORDS:
        typed |= {"lunch", "dinner"}
    if typed:
        return slot in typed
    return slot in ("lunch", "dinner")


def _main_ingredient(recipe: dict) -> str:
    """The head word of the first listed ingredient: usually the protein or the
    star of the dish, and present even when a recipe has no cuisine or tags."""
    names = recipe.get("normalized_names") or []
    return _head(names[0]) if names else ""


def _is_weekday(d: date) -> bool:
    return d.weekday() < 5


def _score(strategy: str, recipe: dict, on: date, slot: str, hits: list,
           used_cuisines: set, used_mains: set) -> Optional[float]:
    """Score one recipe for one (date, slot) under a strategy. None = ineligible."""
    time = recipe.get("total_time")
    if strategy == "quick" and _is_weekday(on) and (time is None or time > QUICK_MINUTES):
        return None  # unknown time is not "quick"

    # Earlier expiry is worth more: 5 base points per hit, up to +7 for urgency.
    urgency = sum(5 + (7 - min(7, (h["expires_on"] - on).days)) for h in hits)

    if strategy == "use_it_up":
        return float(urgency)
    if strategy == "balanced":
        # Variety must be able to beat expiry here, or this plan is just "use it
        # up" under another name. Two signals, because cuisine alone is missing
        # on most imported recipes: a new cuisine and a new main ingredient.
        cuisine = (recipe.get("cuisine") or "").lower()
        main = _main_ingredient(recipe)
        variety = (3.0 if cuisine and cuisine not in used_cuisines else 0.0) \
            + (3.0 if main and main not in used_mains else 0.0)
        return urgency * 0.2 + variety
    # quick
    return urgency * 0.5 + (1.0 if time is not None and time <= QUICK_MINUTES else 0.0)


ALTERNATIVES_PER_SLOT = 3


def _ref(r: dict) -> dict:
    """How a plan entry points at a recipe. A community-library recipe has no row
    in the pantry's own recipe table yet (it is forked on save), so it is named by
    `community_id` and `recipe_id` stays null until the person keeps it."""
    if r.get("community_id"):
        return {"recipe_id": None, "community_id": r["community_id"], "from_community": True}
    return {"recipe_id": r["id"], "community_id": None, "from_community": False}


def _build_one(strategy: str, recipes: list, expiring: list, dates: list,
               slots: tuple, servings_default: int) -> dict:
    used_ids: set = set()
    used_cuisines: set = set()
    used_mains: set = set()
    saved: dict = {}  # normalized item -> {item, expires_on}: each item saved once
    entries: list = []
    gaps: list = []

    for d in dates:
        for slot in slots:
            ranked = []
            for r in recipes:
                if r["id"] in used_ids or not fits_slot(r, slot):
                    continue
                hits = [h for h in recipe_hits(r, expiring, d) if h["normalized"] not in saved]
                sc = _score(strategy, r, d, slot, hits, used_cuisines, used_mains)
                if sc is None:
                    continue
                # highest score wins; on a tie the person's own recipe beats a
                # community one, then the alphabetically first name
                ranked.append((-sc, bool(r.get("community_id")), r["name"].lower(), r, hits))
            if not ranked:
                gaps.append({"plan_date": d.isoformat(), "slot": slot, "alternatives": []})
                continue
            ranked.sort(key=lambda x: (x[0], x[1], x[2]))
            _, _, _, r, hits = ranked[0]
            used_ids.add(r["id"])
            if r.get("cuisine"):
                used_cuisines.add(r["cuisine"].lower())
            if _main_ingredient(r):
                used_mains.add(_main_ingredient(r))
            for h in hits:
                saved[h["normalized"]] = {"item": h["name"], "expires_on": h["expires_on"].isoformat()}
            alternatives = [{
                **_ref(alt),
                "title": alt["name"],
                "servings": alt.get("servings") or servings_default,
                "reasons": [{"item": h["name"], "expires_on": h["expires_on"].isoformat()} for h in alt_hits],
            } for _, _, _, alt, alt_hits in ranked[1:1 + ALTERNATIVES_PER_SLOT]]
            entries.append({
                "plan_date": d.isoformat(),
                "slot": slot,
                **_ref(r),
                "title": r["name"],
                "servings": r.get("servings") or servings_default,
                "source": "suggested",
                "reasons": [{"item": h["name"], "expires_on": h["expires_on"].isoformat()} for h in hits],
                "alternatives": alternatives,
            })
    return {"entries": entries, "gaps": gaps, "saves": list(saved.values())}


def _summary(strategy: str, plan: dict) -> str:
    n = len(plan["saves"])
    meals = len(plan["entries"])
    if strategy == "quick":
        base = f"Weekdays are {QUICK_MINUTES} minutes or less."
    elif strategy == "balanced":
        base = "A mix of cuisines across the week."
    else:
        base = "Ordered so the soonest-expiring items get cooked first."
    saved = f"Uses {n} item{'s' if n != 1 else ''} that would otherwise expire." if n else "Nothing expiring matches your recipes."
    return f"{base} {saved} {meals} meal{'s' if meals != 1 else ''}."


def build_plans(
    recipes: list,
    expiring: list,
    *,
    start: date,
    days: int = 7,
    slots: Iterable[str] = ("dinner",),
    violates: Optional[Callable[[dict], bool]] = None,
    servings_default: int = 4,
    distinct: bool = True,
) -> list:
    """Return up to 3 DISTINCT candidate plans, one per strategy. Nothing is persisted."""
    days = max(1, min(int(days), 14))
    slot_list = tuple(s for s in SLOT_ORDER if s in set(slots)) or ("dinner",)
    dates = [start + timedelta(days=i) for i in range(days)]

    pool = [r for r in recipes if not (violates and violates(r))]

    plans = []
    seen: list = []
    for key, title in STRATEGIES:
        built = _build_one(key, pool, expiring, dates, slot_list, servings_default)
        plan = {
            "key": key,
            "title": title,
            "entries": built["entries"],
            "gaps": built["gaps"],
            "saves": built["saves"],
            "saved_count": len(built["saves"]),
        }
        plan["summary"] = _summary(key, plan)
        # Identical plans are one plan. With little to vary on (a small recipe
        # box, no cuisines) the strategies can converge; offering the same plan
        # under three names is a fake choice, so keep only the first.
        signature = [(e["plan_date"], e["slot"], e["recipe_id"] or e["community_id"]) for e in plan["entries"]]
        if distinct and any(signature == sig for sig, _ in seen):
            continue
        seen.append((signature, key))
        plans.append(plan)
    return plans
