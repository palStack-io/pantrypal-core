"""Cooking mode's "I cooked it" (catch-up Task 10): the count, and taking what was used out of the pantry."""
import asyncio

import pytest
from fastapi import HTTPException


def _run(coro):
    return asyncio.run(coro)


@pytest.fixture
def inventory(monkeypatch):
    import httpx
    state = {"items": [], "cooked": [], "down": False}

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
            return httpx.Response(200, json=state["items"], request=httpx.Request("GET", url))

        async def post(self, url, json=None, **k):
            assert "/checkin/cooked/" in url, url
            item_id = int(url.rsplit("/", 1)[1])
            state["cooked"].append((item_id, json))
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
    assert set(cooked) == {11, 12} and all(set(j) == {"quantity"} for j in cooked.values())   # no person recorded
    assert {d["item_id"] for d in out["deducted"]} == {11, 12}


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
    assert out["times_cooked"] == 1 and out["deducted"] == []


def test_cooking_an_unknown_recipe_is_404(db, make_user, inventory):
    from app.routes.recipes import CookRequest, cook_recipe
    with pytest.raises(HTTPException) as e:
        _run(cook_recipe("nope", CookRequest(), current_user=make_user(db), db=db))
    assert e.value.status_code == 404
