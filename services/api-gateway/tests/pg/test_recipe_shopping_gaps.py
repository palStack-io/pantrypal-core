"""What a recipe still needs (catch-up Task 8): the gaps, and putting them on the shopping list."""
import asyncio

import pytest
from fastapi import HTTPException


def _run(coro):
    return asyncio.run(coro)


@pytest.fixture
def inventory(monkeypatch):
    """The inventory service, faked: its items, and what was posted to the shopping list."""
    import httpx
    state = {"items": [], "posted": [], "list": [], "down": False}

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
            if url.endswith("/shopping-list"):
                return httpx.Response(200, json=state["list"], request=httpx.Request("GET", url))
            assert url.endswith("/items"), url
            return httpx.Response(200, json=state["items"], request=httpx.Request("GET", url))

        async def post(self, url, json=None, **k):
            assert url.endswith("/shopping-list"), url
            state["posted"].append(json)
            return httpx.Response(200, json={"id": len(state["posted"])}, request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    return state


def _recipe(db, make_user):
    from app.routes.recipes import RecipeCreate, create_recipe
    user = make_user(db)
    out = _run(create_recipe(RecipeCreate(name="Omelette", ingredients=[
        {"item": "eggs", "quantity": 3}, {"item": "butter", "quantity": 1, "unit": "tbsp"}, {"item": "chives"}]),
        current_user=user, db=db))
    return user, out["id"]


def test_shopping_gaps_empty_pantry(db, make_user, inventory):
    from app.routes.recipes import get_shopping_gaps
    user, rid = _recipe(db, make_user)
    out = _run(get_shopping_gaps(rid, current_user=user, db=db))
    names = " ".join(m if isinstance(m, str) else str(m.get("item") or m.get("name")) for m in out["missing_ingredients"])
    assert all(w in names for w in ("egg", "butter", "chive"))


def test_shopping_gaps_leave_out_what_the_pantry_has(db, make_user, inventory):
    from app.routes.recipes import get_shopping_gaps
    inventory["items"] = [{"id": 1, "name": "Eggs", "quantity": 12}, {"id": 2, "name": "Butter", "quantity": 1}]
    user, rid = _recipe(db, make_user)
    out = _run(get_shopping_gaps(rid, current_user=user, db=db))
    names = " ".join(str(m) for m in out["missing_ingredients"]).lower()
    assert "chive" in names and "butter" not in names


def test_add_to_shopping_list_posts_each_gap_with_the_recipe_name(db, make_user, inventory):
    from app.routes.recipes import add_gaps_to_shopping_list
    inventory["items"] = [{"id": 1, "name": "Eggs", "quantity": 12}]
    user, rid = _recipe(db, make_user)
    out = _run(add_gaps_to_shopping_list(rid, current_user=user, db=db))
    assert out["added"] == len(inventory["posted"]) == 2
    assert all(p["notes"] == "For recipe: Omelette" for p in inventory["posted"])


def test_gaps_of_an_unknown_recipe_is_404(db, make_user, inventory):
    from app.routes.recipes import get_shopping_gaps
    with pytest.raises(HTTPException) as e:
        _run(get_shopping_gaps("nope", current_user=make_user(db), db=db))
    assert e.value.status_code == 404


def test_add_to_shopping_list_skips_what_is_already_waiting(db, make_user, inventory):
    from app.routes.recipes import add_gaps_to_shopping_list
    inventory["list"] = [{"name": "  BUTTER ", "checked": False}, {"name": "chives", "checked": True}]
    user, rid = _recipe(db, make_user)
    out = _run(add_gaps_to_shopping_list(rid, current_user=user, db=db))
    assert sorted(p["name"].lower() for p in inventory["posted"]) == ["chives", "eggs"]
    assert out["already_on_list"] == 1


def test_inventory_down_is_503_not_everything_missing(db, make_user, inventory):
    from app.routes.recipes import get_shopping_gaps
    inventory["down"] = True               # down from the start: the recipe saves, but no match is stored to fall back on
    user, rid = _recipe(db, make_user)
    with pytest.raises(HTTPException) as e:
        _run(get_shopping_gaps(rid, current_user=user, db=db))
    assert e.value.status_code == 503


def test_missing_names_are_clean_and_once():
    from app.routes.recipes import _missing_names
    assert _missing_names(["  Eggs ", "eggs", {"item": ""}, {}, {"name": "Salt"}, None, 3]) == ["Eggs", "Salt"]
