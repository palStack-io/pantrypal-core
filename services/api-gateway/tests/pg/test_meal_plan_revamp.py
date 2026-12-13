"""Meal plan revamp (catch-up Task 12): leftovers, cues and reminders, meal times, suggestions from the household's own
recipes (no model), cooked through the recipe cook, and the calendar download. Ported from hosted's tests without
the pantry; Core is one household."""
import asyncio
import uuid
from datetime import date, timedelta

import pytest
from fastapi import HTTPException


def _run(coro):
    return asyncio.run(coro)


def _recipe(db, name="Chili", ingredients=None, **kw):
    from app.models import Recipe
    r = Recipe(id=str(uuid.uuid4()), name=name, ingredients=ingredients or [{"item": "beans"}], servings=4, **kw)
    db.add(r)
    db.flush()
    return r


def _plan_dinner(db, user, recipe=None):
    from app.routes import meal_plan as mp
    recipe = recipe or _recipe(db)
    d = date.today() + timedelta(days=2)
    return _run(mp.create_entry(mp.EntryIn(plan_date=d, slot="dinner", recipe_id=recipe.id), user, db))


def test_leftovers_default_to_the_next_days_lunch_and_point_back(db, make_user):
    from app.routes import meal_plan as mp
    user = make_user(db)
    src = _plan_dinner(db, user)
    out = _run(mp.plan_leftovers(src["id"], mp.LeftoversIn(), user, db))
    assert out["leftover_of"] == src["id"] and out["slot"] == "lunch"
    assert out["plan_date"] == (date.fromisoformat(src["plan_date"]) + timedelta(days=1)).isoformat()
    assert out["title"] == "Leftovers: Chili" and out["servings"] == 4


def test_one_set_of_leftovers_per_meal_and_none_of_leftovers(db, make_user):
    from app.routes import meal_plan as mp
    user = make_user(db)
    src = _plan_dinner(db, user)
    first = _run(mp.plan_leftovers(src["id"], mp.LeftoversIn(), user, db))
    with pytest.raises(HTTPException) as dup:
        _run(mp.plan_leftovers(src["id"], mp.LeftoversIn(), user, db))
    assert dup.value.status_code == 409
    with pytest.raises(HTTPException) as chain:
        _run(mp.plan_leftovers(first["id"], mp.LeftoversIn(), user, db))
    assert chain.value.status_code == 422


def test_leftovers_are_not_counted_twice_in_the_shopping_list(db, make_user):
    from app.routes import meal_plan as mp
    user = make_user(db)
    src = _plan_dinner(db, user)
    _run(mp.plan_leftovers(src["id"], mp.LeftoversIn(), user, db))
    d = date.fromisoformat(src["plan_date"])
    both = [e for e in mp._entries_in_range(db, d, d + timedelta(days=2)) if e.recipe_id]
    assert len(both) == 2
    assert [e.id for e in both if not e.cooked_at and not e.leftover_of] == [src["id"]]


def test_cue_and_one_reminder_can_be_set_changed_and_cleared(db, make_user):
    from app.routes import meal_plan as mp
    user = make_user(db)
    src = _plan_dinner(db, user)
    out = _run(mp.update_entry(src["id"], mp.EntryPatch(cue="  after work ", remind_time="17:00"), user, db))
    assert out["cue"] == "after work" and out["remind_time"] == "17:00"
    out = _run(mp.update_entry(src["id"], mp.EntryPatch(remind_time="", cue=""), user, db))
    assert out["cue"] is None and out["remind_time"] is None


def test_a_bad_reminder_time_is_refused(db, make_user):
    from app.routes import meal_plan as mp
    user = make_user(db)
    src = _plan_dinner(db, user)
    with pytest.raises(HTTPException) as e:
        _run(mp.update_entry(src["id"], mp.EntryPatch(remind_time="25:00"), user, db))
    assert e.value.status_code == 422


def test_meal_times_default_when_unset_and_can_be_set(db, make_user):
    from app.routes import meal_plan as mp
    from app.services.mealplan_ics import DEFAULT_MEAL_TIMES
    user = make_user(db)
    assert _run(mp.get_meal_times(user, db))["times"] == DEFAULT_MEAL_TIMES
    out = _run(mp.set_meal_times(mp.MealTimesIn(times={"dinner": "19:15"}), user, db))
    assert out["times"]["dinner"] == "19:15" and out["times"]["lunch"] == DEFAULT_MEAL_TIMES["lunch"]
    out = _run(mp.set_meal_times(mp.MealTimesIn(times={"lunch": "13:00"}), user, db))
    assert out["times"] == {**DEFAULT_MEAL_TIMES, "dinner": "19:15", "lunch": "13:00"}   # the other slot kept its time
    for bad in ("99:00", "7:00", "dinner"):
        with pytest.raises(HTTPException) as e:
            _run(mp.set_meal_times(mp.MealTimesIn(times={"dinner": bad}), user, db))
        assert e.value.status_code == 422


def test_suggestions_use_expiring_items_and_never_call_a_model(db, make_user, monkeypatch):
    from app.routes import meal_plan as mp
    user = make_user(db)
    _recipe(db, name="Spinach pie", ingredients=[{"item": "spinach"}], total_time=30)
    _recipe(db, name="Plain rice", ingredients=[{"item": "rice"}], total_time=20)
    tomorrow = (date.today() + timedelta(days=1)).isoformat()

    async def fake_items():
        return [{"id": 1, "name": "Spinach", "expiry_date": tomorrow, "quantity": 1}]
    monkeypatch.setattr(mp, "_fetch_pantry_items", fake_items)
    import httpx

    def no_network(*a, **k):
        raise AssertionError("suggestions made a request")
    monkeypatch.setattr(httpx.AsyncClient, "send", no_network)
    out = _run(mp.suggest_plans(mp.SuggestIn(start=date.today(), days=2), user, db))
    plan = next(p for p in out["plans"] if p["key"] == "use_it_up")
    first = plan["entries"][0]
    assert first["title"] == "Spinach pie" and first["reasons"][0]["item"].lower() == "spinach"


def test_planner_skips_recipes_with_a_household_allergen(db, make_user, monkeypatch):
    """Allergens are the union across everyone in the household: a housemate's, not the asker's, still counts."""
    from app.models import UserCookingPreferences
    from app.routes import meal_plan as mp
    asker, housemate = make_user(db), make_user(db)
    db.add(UserCookingPreferences(user_id=housemate.id, allergens=["peanuts"]))
    _recipe(db, name="Satay noodles", ingredients=[{"item": "peanut butter"}, {"item": "noodles"}])
    _recipe(db, name="Rice bowl", ingredients=[{"item": "rice"}])
    db.flush()

    async def no_items():
        return []
    monkeypatch.setattr(mp, "_fetch_pantry_items", no_items)
    out = _run(mp.suggest_plans(mp.SuggestIn(start=date.today(), days=3), asker, db))
    titles = [e["title"] for p in out["plans"] for e in p["entries"]]
    assert "Satay noodles" not in titles and "Rice bowl" in titles


def test_the_export_carries_the_cue_the_alarm_and_the_household_times(db, make_user):
    from app.routes import meal_plan as mp
    user = make_user(db)
    src = _plan_dinner(db, user)
    _run(mp.set_meal_times(mp.MealTimesIn(times={"dinner": "18:30"}), user, db))
    _run(mp.update_entry(src["id"], mp.EntryPatch(cue="after work", remind_time="17:00"), user, db))
    d = date.fromisoformat(src["plan_date"])
    body = _run(mp.export_ics(d, d, user, db)).body.decode().replace("\r\n ", "")
    assert "When: after work" in body and "BEGIN:VALARM" in body and "TRIGGER:-PT90M" in body
    assert "T183000" in body


def test_cooking_a_planned_meal_goes_through_the_recipe_cook(db, make_user, monkeypatch):
    from app.routes import meal_plan as mp
    from app.routes import recipes as recipe_routes
    user = make_user(db)
    src = _plan_dinner(db, user)
    seen = {}

    async def fake_cook(recipe_id, body, current_user, db):
        seen["args"] = (recipe_id, body.reduce_inventory, body.servings)
        return {"deducted": [{"item_id": 1}]}
    monkeypatch.setattr(recipe_routes, "cook_recipe", fake_cook)
    out = _run(mp.mark_entry_cooked(src["id"], user, db, mp.CookedIn(reduce_inventory=True)))
    assert seen["args"] == (src["recipe_id"], True, 4) and out["deducted"] == [{"item_id": 1}] and out["cooked_at"]


def test_meal_plan_columns_on_existing_db(pg_engine):
    from sqlalchemy import inspect
    cols = {c["name"] for c in inspect(pg_engine).get_columns("meal_plan_entries")}
    assert {"leftover_of", "cue", "remind_time"} <= cols
    assert {"household_settings", "user_cooking_preferences"} <= set(inspect(pg_engine).get_table_names())


def test_cooking_preferences_are_per_person_and_validated(db, make_user):
    from pydantic import ValidationError
    from app.routes.users import CookingPreferencesUpdate, get_cooking_preferences, update_cooking_preferences
    ann, sam = make_user(db), make_user(db)
    _run(update_cooking_preferences(CookingPreferencesUpdate(allergens=["  peanuts "], dietary=["vegetarian"]), ann, db))
    assert _run(get_cooking_preferences(ann, db))["allergens"] == ["peanuts"]
    assert _run(get_cooking_preferences(sam, db))["allergens"] == []
    with pytest.raises(ValidationError):
        CookingPreferencesUpdate(allergens=["x" * 41])


def test_cooking_leftovers_takes_nothing_out_again(db, make_user, monkeypatch):
    from app.routes import meal_plan as mp
    from app.routes import recipes as recipe_routes
    user = make_user(db)
    src = _plan_dinner(db, user)
    left = _run(mp.plan_leftovers(src["id"], mp.LeftoversIn(), user, db))
    called = []

    async def fake_cook(*a, **k):
        called.append(1)
        return {"deducted": []}
    monkeypatch.setattr(recipe_routes, "cook_recipe", fake_cook)
    out = _run(mp.mark_entry_cooked(left["id"], user, db, mp.CookedIn(reduce_inventory=True)))
    assert out["cooked_at"] and called == [] and out["deducted"] == []


@pytest.fixture
def shop(monkeypatch):
    import httpx
    from app.routes import recipes as recipe_routes
    state = {"list": [], "posted": []}

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get(self, url, **k):
            return httpx.Response(200, json=state["list"], request=httpx.Request("GET", url))

        async def post(self, url, json=None, **k):
            state["posted"].append(json["name"])
            return httpx.Response(200, json={}, request=httpx.Request("POST", url))
    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)

    async def rematch(db, user_id, expiring_days=7):
        return {}
    monkeypatch.setattr(recipe_routes, "rematch_user", rematch)
    return state


def test_plan_to_shopping_list_skips_leftovers_and_what_is_waiting(db, make_user, shop):
    from app.models import UserRecipePreference
    from app.routes import meal_plan as mp
    user = make_user(db)
    r = _recipe(db, ingredients=[{"item": "beans"}, {"item": "onion"}])
    src = _plan_dinner(db, user, r)
    _run(mp.plan_leftovers(src["id"], mp.LeftoversIn(), user, db))
    db.add(UserRecipePreference(user_id=user.id, recipe_id=r.id, missing_ingredients=["beans", "Onion"]))
    db.flush()
    shop["list"] = [{"name": "onion", "checked": False}]
    d = date.fromisoformat(src["plan_date"])
    out = _run(mp.plan_to_shopping_list(mp.RangeIn(start=d, end=d + timedelta(days=2)), user, db))
    assert shop["posted"] == ["beans"] and out["added"] == 1 and out["already_on_list"] == 1 and out["recipes"] == 1


def test_sign_in_off_can_plan_but_not_keep_preferences(db, make_user):
    from app.models import User
    from app.routes import meal_plan as mp
    from app.routes.users import CookingPreferencesUpdate, update_cooking_preferences
    standin = User(id="default-user-001", username="default_user", password_hash="", email="d@example.com")
    out = _run(mp.create_entry(mp.EntryIn(plan_date=date.today(), slot="dinner", title="Soup"), standin, db))
    assert out["title"] == "Soup"
    with pytest.raises(HTTPException) as e:
        _run(update_cooking_preferences(CookingPreferencesUpdate(allergens=["nuts"]), standin, db))
    assert e.value.status_code == 400


def test_a_wheat_allergy_rules_out_bread_and_pasta():
    from app.services.restrictions import restriction_warnings
    assert restriction_warnings([{"item": "spaghetti pasta"}], [], ["wheat"])
    assert not restriction_warnings([{"item": "rice"}], [], ["wheat"])
