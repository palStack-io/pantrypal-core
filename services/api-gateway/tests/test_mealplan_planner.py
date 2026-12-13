"""Meal plan suggestions — pure ranking logic, no DB, no LLM."""
from datetime import date, timedelta

from app.services.mealplan_planner import build_plans, fits_slot, item_matches

START = date(2026, 10, 12)  # a Monday


def _r(rid, name, names, time=25, cuisine="Italian", tags=None, servings=4):
    return {
        "id": rid, "name": name, "ingredients": [{"item": n} for n in names],
        "normalized_names": names, "total_time": time, "cuisine": cuisine,
        "tags": tags or [], "category": [], "servings": servings,
    }


def _exp(name, days, base=START):
    return {"name": name, "normalized": name, "expires_on": base + timedelta(days=days)}


def _all(recipes, expiring, **kw):
    """Every strategy's plan, even identical ones, for tests that inspect ONE strategy."""
    return build_plans(recipes, expiring, distinct=False, **kw)


def _plan(plans, key):
    return next(p for p in plans if p["key"] == key)


def test_returns_three_named_strategies_when_they_differ():
    recipes = [
        _r("a", "Spinach pie", ["spinach"], cuisine="Italian", time=60),
        _r("b", "Beet gnocchi", ["beet"], cuisine="Italian", time=60),
        _r("c", "Pad thai", ["noodle"], cuisine="Thai", time=20),
    ]
    plans = build_plans(recipes, [_exp("spinach", 1), _exp("beet", 2)], start=START, days=2)
    assert [p["key"] for p in plans] == ["use_it_up", "balanced", "quick"]


def test_identical_plans_are_not_offered_three_times():
    """One recipe, nothing expiring: every strategy picks the same meal."""
    plans = build_plans([_r("1", "Soup", ["leek"])], [], start=START, days=1)
    assert len(plans) == 1 and plans[0]["key"] == "use_it_up"


def test_balanced_varies_on_main_ingredient_when_cuisine_is_missing():
    """Most imported recipes have no cuisine; the main ingredient must still
    keep Balanced from serving chicken three nights running."""
    recipes = [
        _r("c1", "Chicken curry", ["chicken"], cuisine=None),
        _r("c2", "Chicken tacos", ["chicken"], cuisine=None),
        _r("f1", "Fish pie", ["cod"], cuisine=None),
    ]
    p = _plan(build_plans(recipes, [], start=START, days=2), "balanced")
    mains = [next(r for r in recipes if r["id"] == e["recipe_id"])["normalized_names"][0] for e in p["entries"]]
    assert len(set(mains)) == 2


def test_use_it_up_puts_soonest_expiring_first():
    recipes = [
        _r("a", "Spinach pie", ["spinach"]),
        _r("b", "Pepper traybake", ["peppers"]),
    ]
    expiring = [_exp("spinach", 1), _exp("peppers", 5)]
    p = _plan(build_plans(recipes, expiring, start=START, days=2), "use_it_up")
    assert [e["recipe_id"] for e in p["entries"]] == ["a", "b"]
    assert p["entries"][0]["reasons"][0]["item"] == "spinach"
    assert p["saved_count"] == 2


def test_item_already_expired_by_that_day_is_not_credited():
    recipes = [_r("a", "Spinach pie", ["spinach"]), _r("z", "Zucchini bake", ["zucchini"])]
    # spinach expires day 0; planning day 1 first must not claim it
    expiring = [_exp("spinach", 0)]
    p = _plan(build_plans(recipes, expiring, start=START + timedelta(days=1), days=1), "use_it_up")
    assert p["saved_count"] == 0


def test_each_expiring_item_is_saved_once():
    recipes = [
        _r("a", "Spinach pie", ["spinach"]),
        _r("b", "Spinach soup", ["spinach"]),
        _r("c", "Beet salad", ["beet"]),
    ]
    p = _plan(build_plans(recipes, [_exp("spinach", 2), _exp("beet", 3)], start=START, days=2), "use_it_up")
    # second meal should go to the beet recipe, not a second spinach dish
    # tie between the two spinach dishes goes to the alphabetically first name
    assert {e["recipe_id"] for e in p["entries"]} == {"a", "c"}
    assert p["saved_count"] == 2


def test_recipe_not_repeated_within_a_plan():
    p = _plan(_all([_r("a", "Only one", ["rice"])], [], start=START, days=3), "balanced")
    assert len(p["entries"]) == 1
    assert len(p["gaps"]) == 2


def test_gaps_are_reported_not_invented():
    p = _plan(build_plans([], [], start=START, days=2), "use_it_up")
    assert p["entries"] == []
    assert p["gaps"] == [
        {"plan_date": "2026-10-12", "slot": "dinner", "alternatives": []},
        {"plan_date": "2026-10-13", "slot": "dinner", "alternatives": []},
    ]


def test_allergen_violation_is_excluded_not_flagged():
    recipes = [_r("a", "Peanut noodles", ["peanut"]), _r("b", "Rice bowl", ["rice"])]
    plans = build_plans(
        recipes, [_exp("peanut", 1)], start=START, days=2,
        violates=lambda r: any("peanut" in n for n in r["normalized_names"]),
    )
    for p in plans:
        assert all(e["recipe_id"] != "a" for e in p["entries"])


def test_quick_plan_keeps_weekdays_under_thirty_minutes():
    recipes = [_r("slow", "Braise", ["beef"], time=180), _r("fast", "Omelette", ["egg"], time=10)]
    p = _plan(build_plans(recipes, [], start=START, days=1), "quick")  # Monday
    assert [e["recipe_id"] for e in p["entries"]] == ["fast"]
    assert len(p["gaps"]) == 0


def test_quick_plan_unknown_time_is_not_quick_on_weekdays():
    p = _plan(build_plans([_r("x", "Mystery", ["x"], time=None)], [], start=START, days=1), "quick")
    assert p["entries"] == [] and len(p["gaps"]) == 1


def test_quick_plan_allows_long_cooks_on_weekends():
    sat = date(2026, 10, 17)
    p = _plan(_all([_r("slow", "Braise", ["beef"], time=180)], [], start=sat, days=1), "quick")
    assert len(p["entries"]) == 1


def test_balanced_prefers_new_cuisines():
    recipes = [
        _r("i1", "Aglio e olio", ["pasta"], cuisine="Italian"),
        _r("i2", "Bolognese", ["beef"], cuisine="Italian"),
        _r("t1", "Pad thai", ["noodle"], cuisine="Thai"),
    ]
    p = _plan(build_plans(recipes, [], start=START, days=2), "balanced")
    cuisines = [next(r for r in recipes if r["id"] == e["recipe_id"])["cuisine"] for e in p["entries"]]
    assert len(set(cuisines)) == 2


def test_slot_fit_defaults_and_explicit_types():
    assert fits_slot(_r("a", "x", []), "dinner")
    assert fits_slot(_r("a", "x", []), "lunch")
    assert not fits_slot(_r("a", "x", []), "breakfast")
    assert not fits_slot(_r("a", "x", []), "snack")
    assert fits_slot(_r("a", "x", [], tags=["Breakfast"]), "breakfast")
    assert not fits_slot(_r("a", "x", [], tags=["Breakfast"]), "dinner")


def test_multiple_slots_per_day_in_canonical_order():
    recipes = [
        _r("b", "Pancakes", ["flour"], tags=["breakfast"]),
        _r("d", "Pasta", ["pasta"]),
    ]
    p = _plan(_all(recipes, [], start=START, days=1, slots=("dinner", "breakfast")), "balanced")
    assert [e["slot"] for e in p["entries"]] == ["breakfast", "dinner"]


def test_days_is_clamped():
    plans = build_plans([], [], start=START, days=999)
    assert len(plans[0]["gaps"]) == 14


def test_item_matches_head_noun():
    assert item_matches("baby spinach", "spinach")
    assert item_matches("spinach", "spinach")
    assert not item_matches("chicken breast", "chicken stock")  # heads differ: breast vs stock
    assert not item_matches("", "spinach")


def test_deterministic():
    recipes = [_r(str(i), f"R{i}", [f"i{i}"]) for i in range(6)]
    a = build_plans(recipes, [], start=START, days=5)
    b = build_plans(recipes, [], start=START, days=5)
    assert a == b


def test_balanced_and_use_it_up_actually_differ():
    """If variety cannot beat expiry the three cards are one plan three times."""
    recipes = [
        _r("a", "Spinach pie", ["spinach"], cuisine="Italian"),
        _r("b", "Beet gnocchi", ["beet"], cuisine="Italian"),
        _r("c", "Pad thai", ["noodle"], cuisine="Thai"),
    ]
    expiring = [_exp("spinach", 1), _exp("beet", 2)]
    plans = build_plans(recipes, expiring, start=START, days=2)
    use_it_up = [e["recipe_id"] for e in _plan(plans, "use_it_up")["entries"]]
    balanced = [e["recipe_id"] for e in _plan(plans, "balanced")["entries"]]
    assert use_it_up == ["a", "b"]          # both expiring Italian dishes first
    assert balanced == ["a", "c"]           # second night goes to a new cuisine
    assert use_it_up != balanced


# ── Per-slot alternatives and community ideas (Phase 3) ──────────────────────

def _c(cid, name, names, **kw):
    r = _r("c:" + cid, name, names, **kw)
    r["community_id"] = cid
    return r


def test_each_entry_carries_ranked_alternatives_never_the_chosen_recipe():
    recipes = [
        _r("a", "Spinach pie", ["spinach"]),
        _r("b", "Spinach soup", ["spinach"], cuisine="French"),
        _r("c", "Spinach curry", ["spinach"], cuisine="Indian"),
        _r("d", "Plain rice", ["rice"]),
        _r("e", "Garlic noodles", ["noodle"]),
    ]
    plan = _plan(_all(recipes, [_exp("spinach", 1)], start=START, days=1), "use_it_up")
    entry = plan["entries"][0]
    alts = entry["alternatives"]
    assert 1 <= len(alts) <= 3
    assert entry["recipe_id"] not in [a["recipe_id"] for a in alts]
    # ranked: spinach recipes (they save an expiring item) come before the others
    assert alts[0]["title"].startswith("Spinach")
    assert all({"recipe_id", "community_id", "title", "servings", "reasons", "from_community"} <= set(a) for a in alts)


def test_a_gap_has_no_alternatives():
    plan = _plan(_all([_r("a", "Pancakes", ["flour"], tags=["breakfast"])], [], start=START, days=1, slots=("dinner",)), "use_it_up")
    assert plan["entries"] == []
    assert plan["gaps"] == [{"plan_date": START.isoformat(), "slot": "dinner", "alternatives": []}]


def test_a_violating_recipe_is_never_an_alternative():
    recipes = [_r("a", "Nut pie", ["spinach", "peanut"]), _r("b", "Spinach soup", ["spinach"]), _r("c", "Spinach pie", ["spinach"])]
    violates = lambda r: "peanut" in r["normalized_names"]  # noqa: E731
    plan = _plan(_all(recipes, [_exp("spinach", 1)], start=START, days=1, violates=violates), "use_it_up")
    ids = [plan["entries"][0]["recipe_id"]] + [a["recipe_id"] for a in plan["entries"][0]["alternatives"]]
    assert "a" not in ids


def test_alternatives_never_repeat_a_recipe_already_used_earlier_in_the_plan():
    recipes = [_r(str(i), f"Spinach dish {i}", ["spinach"]) for i in range(6)]
    plan = _plan(_all(recipes, [_exp("spinach", 5)], start=START, days=3), "use_it_up")
    used = set()
    for e in plan["entries"]:
        assert e["recipe_id"] not in used
        for a in e["alternatives"]:
            assert a["recipe_id"] not in used
        used.add(e["recipe_id"])


def test_community_recipes_are_named_by_community_id_and_own_recipes_win_a_tie():
    recipes = [_r("own", "My spinach pie", ["spinach"]), _c("u1", "Community spinach pie", ["spinach"])]
    plan = _plan(_all(recipes, [_exp("spinach", 1)], start=START, days=1), "use_it_up")
    e = plan["entries"][0]
    assert e["recipe_id"] == "own" and e["from_community"] is False and e["community_id"] is None
    alt = e["alternatives"][0]
    assert alt["recipe_id"] is None and alt["community_id"] == "u1" and alt["from_community"] is True


def test_a_community_recipe_can_be_the_pick_when_it_saves_more():
    recipes = [_r("own", "Plain rice", ["rice"]), _c("u1", "Community spinach pie", ["spinach"])]
    plan = _plan(_all(recipes, [_exp("spinach", 1)], start=START, days=1), "use_it_up")
    e = plan["entries"][0]
    assert e["recipe_id"] is None and e["community_id"] == "u1" and e["from_community"] is True
