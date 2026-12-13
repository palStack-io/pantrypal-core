"""Cooking mode's "I cooked it" (catch-up Task 10): the count, and taking what was used out of the pantry."""
import asyncio

import pytest
from fastapi import HTTPException


def _run(coro):
    return asyncio.run(coro)


@pytest.fixture
def inventory(monkeypatch):
    import httpx
    state = {"items": [], "cooked": [], "down": False, "gets": 0}

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get(self, url, **k):
            if state["down"]:
                raise httpx.ConnectError("down")
            assert url.endswith("/items"), url
            state["gets"] += 1
            return httpx.Response(200, json=state["items"], request=httpx.Request("GET", url))

        async def post(self, url, json=None, **k):
            assert "/checkin/cooked/" in url, url
            item_id = int(url.rsplit("/", 1)[1])
            state["cooked"].append((item_id, json))
            if state.get("use_up"):
                state["items"] = [i for i in state["items"] if i["id"] != item_id]
            return httpx.Response(200, json={"used": json["quantity"], "name": "x", "left": 0}, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    return state


def _recipe(db, make_user):
    from app.routes.recipes import RecipeCreate, create_recipe
    user = make_user(db)
    out = _run(create_recipe(RecipeCreate(name="Omelette", ingredients=[
        {"item": "eggs", "quantity": 3}, {"item": "butter", "quantity": 1, "unit": "tbsp"}, {"item": "chives"}]),
        current_user=user, db=db))
    return user, out["id"]


def test_cook_takes_items_out_and_logs_cooked(db, make_user, inventory):
    from app.routes.recipes import CookRequest, cook_recipe
    inventory["items"] = [{"id": 11, "name": "Eggs", "quantity": 12}, {"id": 12, "name": "Butter", "quantity": 1}]
    user, rid = _recipe(db, make_user)
    out = _run(cook_recipe(rid, CookRequest(reduce_inventory=True), current_user=user, db=db))
    assert out["times_cooked"] == 1
    cooked = dict((i, j) for i, j in inventory["cooked"])
    # The eggs matched outright; "1 tbsp butter" against a count of butter is partial and is left to adjust.
    assert set(cooked) == {11} and all(set(j) == {"quantity"} for j in cooked.values())   # no person recorded
    assert {d["item_id"] for d in out["deducted"]} == {11}
    assert cooked[11]["quantity"] == 3     # three eggs


def test_cook_takes_out_only_outright_matches_once_each_and_scaled(db, make_user, inventory):
    from app.routes.recipes import CookRequest, RecipeCreate, cook_recipe, create_recipe
    user = make_user(db)
    rid = _run(create_recipe(RecipeCreate(name="Eggs twice", servings=2, ingredients=[
        {"item": "eggs", "quantity": 2}, {"item": "eggs", "quantity": 1},           # the same pantry item twice
        {"item": "olive oil", "quantity": 1, "unit": "tbsp"},                      # a spoonful from a bottle: partial
    ]), current_user=user, db=db))["id"]
    inventory["items"] = [{"id": 11, "name": "Eggs", "quantity": 12}, {"id": 13, "name": "Olive oil", "quantity": 1}]
    _run(cook_recipe(rid, CookRequest(reduce_inventory=True, servings=4), current_user=user, db=db))
    assert inventory["cooked"] == [(11, {"quantity": 6})]   # (2 + 1) x 2 servings, once; the oil left alone


def test_cook_reports_what_could_not_be_taken_out(db, make_user, inventory, monkeypatch):
    import httpx
    from app.routes.recipes import CookRequest, cook_recipe
    inventory["items"] = [{"id": 11, "name": "Eggs", "quantity": 12}]
    user, rid = _recipe(db, make_user)
    real_post = httpx.AsyncClient.post

    async def failing(self, url, json=None, **k):
        return httpx.Response(404, json={}, request=httpx.Request("POST", url))
    monkeypatch.setattr(httpx.AsyncClient, "post", failing)
    out = _run(cook_recipe(rid, CookRequest(reduce_inventory=True), current_user=user, db=db))
    assert out["failed"] == 1 and out["deducted"] == []
    monkeypatch.setattr(httpx.AsyncClient, "post", real_post)


def test_cook_without_taking_out_only_counts(db, make_user, inventory):
    from app.routes.recipes import CookRequest, cook_recipe
    user, rid = _recipe(db, make_user)
    _run(cook_recipe(rid, CookRequest(), current_user=user, db=db))
    out = _run(cook_recipe(rid, CookRequest(), current_user=user, db=db))
    assert out["times_cooked"] == 2 and out["deducted"] == [] and inventory["cooked"] == []


def test_cook_still_counts_when_the_pantry_is_unreachable(db, make_user, inventory):
    from app.routes.recipes import CookRequest, cook_recipe
    inventory["down"] = True
    user, rid = _recipe(db, make_user)
    out = _run(cook_recipe(rid, CookRequest(reduce_inventory=True), current_user=user, db=db))
    assert out["times_cooked"] == 1 and out["deducted"] == [] and out["pantry_unreachable"] is True


def test_cooking_an_unknown_recipe_is_404(db, make_user, inventory):
    from app.routes.recipes import CookRequest, cook_recipe
    with pytest.raises(HTTPException) as e:
        _run(cook_recipe("nope", CookRequest(), current_user=make_user(db), db=db))
    assert e.value.status_code == 404


# Found by the stranger walk (catch-up Task 17): a new recipe showed no pantry matches, and a cooked one still said
# "Have" for what was used, until someone found "Match with my pantry again".
def test_a_new_recipe_comes_back_matched_to_the_pantry(db, make_user, inventory):
    inventory["items"] = [{"id": 11, "name": "Eggs", "quantity": 12}]
    user, rid = _recipe(db, make_user)
    from app.routes.recipes import get_user_preference
    pref = get_user_preference(db, user.id, rid)
    assert pref is not None and any(m.get("status") == "available" for m in (pref.ingredient_matches or []))


def test_cooking_re_matches_after_taking_food_out(db, make_user, inventory):
    from app.routes.recipes import CookRequest, cook_recipe, get_user_preference, rematch_user
    inventory["items"] = [{"id": 11, "name": "Eggs", "quantity": 3}]
    inventory["use_up"] = True             # the three eggs are all there were
    user, rid = _recipe(db, make_user)
    _run(rematch_user(db, user.id))        # matched before cooking: the eggs are "available"
    _run(cook_recipe(rid, CookRequest(reduce_inventory=True), current_user=user, db=db))
    db.expire_all()
    matches = get_user_preference(db, user.id, rid).ingredient_matches or []
    eggs = [m for m in matches if "egg" in (m.get("name") or "").lower()]
    assert eggs and all(m.get("status") != "available" for m in eggs), matches


def test_a_recipe_still_saves_when_the_pantry_cannot_be_read(db, make_user, inventory):
    from app.models import Recipe
    inventory["down"] = True
    user, rid = _recipe(db, make_user)
    assert db.query(Recipe).filter(Recipe.id == rid).first() is not None


def test_editing_ingredients_and_scale_save_re_match(db, make_user, inventory):
    from app.routes.recipes import (RecipeUpdate, ScaleSaveRequest, get_user_preference, scale_and_save,
                                    update_recipe)
    inventory["items"] = [{"id": 11, "name": "Eggs", "quantity": 12}, {"id": 14, "name": "Spinach", "quantity": 1}]
    user, rid = _recipe(db, make_user)
    _run(update_recipe(rid, RecipeUpdate(ingredients=[{"item": "spinach", "quantity": 1}]), current_user=user, db=db))
    matches = get_user_preference(db, user.id, rid).ingredient_matches or []
    assert [m.get("name") for m in matches] == ["spinach"] and matches[0].get("status") == "available"
    copy = _run(scale_and_save(rid, ScaleSaveRequest(servings=8), current_user=user, db=db))
    assert get_user_preference(db, user.id, copy["id"]) is not None


def test_a_failing_re_match_leaves_the_session_usable(db, make_user, inventory, monkeypatch):
    from app.models import Recipe
    from app.routes import recipes as routes

    async def broken(db_, user_id, **k):
        db_.add(Recipe(id=None, name=None))        # a flush that fails inside the re-match
        db_.flush()
    monkeypatch.setattr(routes, "rematch_user", broken)
    user, rid = _recipe(db, make_user)              # the save still answers, with the recipe
    assert db.query(Recipe).filter(Recipe.id == rid).first() is not None
