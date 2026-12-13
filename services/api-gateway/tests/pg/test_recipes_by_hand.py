"""Recipes made by hand (catch-up Task 7): create, edit, a scaled copy, and every household member sees them.

Handlers are called directly, like the rest of tests/pg. Core has no plan gate, so the scaled copy is for everyone."""
import asyncio

import pytest
from fastapi import HTTPException
from pydantic import ValidationError


def _run(coro):
    return asyncio.run(coro)


def _body(name="Toast", **kw):
    from app.routes.recipes import RecipeCreate
    data = {"name": name, "ingredients": [{"item": "bread", "quantity": 2, "unit": "slice"},
                                          {"item": "salt", "quantity": 1, "unit": "pinch", "scalable": False}],
            "instructions": ["Toast it"], "servings": 2}
    data.update(kw)
    return RecipeCreate(**data)


def test_create_recipe_by_hand_minimal(db, make_user):
    from app.routes.recipes import RecipeCreate, create_recipe
    user = make_user(db)
    out = _run(create_recipe(RecipeCreate(name="  Toast  "), current_user=user, db=db))
    assert out["name"] == "Toast" and out["source"] == "manual" and out["ingredients"] == [] and out["servings"] == 4
    assert out["system_recipe"] is False and out["imported_by_user_id"] == user.id


def test_create_stores_normalised_ingredients_and_total_time(db, make_user):
    from app.models import Recipe
    from app.routes.recipes import create_recipe
    user = make_user(db)
    out = _run(create_recipe(_body(prep_time=5, cook_time=3), current_user=user, db=db))
    row = db.get(Recipe, out["id"])
    assert row.total_time == 8
    assert row.normalized_ingredient_names and "bread" in " ".join(row.normalized_ingredient_names)


def test_recipe_visible_to_every_household_user(db, make_user):
    from app.routes.recipes import create_recipe, get_recipes, update_recipe, RecipeUpdate
    ann, sam = make_user(db), make_user(db)
    out = _run(create_recipe(_body("Shared soup"), current_user=ann, db=db))
    listed = _run(get_recipes(current_user=sam, db=db, limit=500, offset=0, sort_by="name", order="asc", favorite_only=False))
    assert out["id"] in [r["id"] for r in listed["recipes"]]
    edited = _run(update_recipe(out["id"], RecipeUpdate(name="Sam's soup"), current_user=sam, db=db))
    assert edited["name"] == "Sam's soup"


def test_edit_changes_only_what_was_sent(db, make_user):
    from app.routes.recipes import RecipeUpdate, create_recipe, update_recipe
    user = make_user(db)
    out = _run(create_recipe(_body(prep_time=5, cook_time=3), current_user=user, db=db))
    edited = _run(update_recipe(out["id"], RecipeUpdate(cook_time=10), current_user=user, db=db))
    assert edited["name"] == "Toast" and edited["cook_time"] == 10 and edited["total_time"] == 15
    assert len(edited["ingredients"]) == 2


def test_edit_unknown_recipe_is_404(db, make_user):
    from app.routes.recipes import RecipeUpdate, update_recipe
    with pytest.raises(HTTPException) as e:
        _run(update_recipe("nope", RecipeUpdate(name="x"), current_user=make_user(db), db=db))
    assert e.value.status_code == 404


def test_scale_save_makes_a_copy_and_keeps_unscalable_amounts(db, make_user):
    from app.routes.recipes import ScaleSaveRequest, create_recipe, scale_and_save
    user = make_user(db)
    out = _run(create_recipe(_body(), current_user=user, db=db))
    copy = _run(scale_and_save(out["id"], ScaleSaveRequest(servings=6), current_user=user, db=db))
    assert copy["id"] != out["id"] and copy["name"] == "Toast (6 servings)" and copy["servings"] == 6
    assert [i["quantity"] for i in copy["ingredients"]] == [6, 1]   # bread x3, the pinch of salt stays


def test_bad_input_is_refused(db):
    from app.routes.recipes import RecipeCreate, ScaleSaveRequest
    for bad in ({"name": "   "}, {"name": "x", "source": "ai_generated"}, {"name": "x", "servings": 0},
                {"name": "x", "ingredients": [{"item": ""}]}, {"name": "x", "ingredients": [{"item": "   "}]},
                {"name": "x", "ingredients": [{"item": "salt", "quantity": -1}]},
                {"name": "x", "source_url": "https://e.com/" + "a" * 500},
                {"name": "x", "instructions": ["a" * 5001]}, {"name": "x", "tags": ["t"] * 31},
                {"name": "x", "nutrition": {"calories": "lots"}}, {"name": "x", "nutrition": {"vibes": 3}}):
        with pytest.raises(ValidationError):
            RecipeCreate(**bad)
    with pytest.raises(ValidationError):
        ScaleSaveRequest(servings=0)
    from app.routes.recipes import RecipeUpdate
    with pytest.raises(ValidationError):
        RecipeUpdate(name="   ")


def test_edit_can_clear_optional_fields_but_not_the_name(db, make_user):
    from app.routes.recipes import RecipeUpdate, create_recipe, update_recipe
    user = make_user(db)
    out = _run(create_recipe(_body(prep_time=5, cook_time=3, description="Crisp"), current_user=user, db=db))
    edited = _run(update_recipe(out["id"], RecipeUpdate(description=None, cook_time=None, name=None), current_user=user, db=db))
    assert edited["description"] is None and edited["cook_time"] is None and edited["name"] == "Toast"
    assert edited["total_time"] == 5


def test_scaled_copy_name_fits_and_keeps_its_credit(db, make_user):
    from app.routes.recipes import ScaleSaveRequest, create_recipe, scale_and_save
    user = make_user(db)
    out = _run(create_recipe(_body(name="N" * 255, source="url_import", source_url="https://example.com/r",
                                   site_name="Example", author="Ann"), current_user=user, db=db))
    copy = _run(scale_and_save(out["id"], ScaleSaveRequest(servings=10), current_user=user, db=db))
    assert len(copy["name"]) <= 255 and copy["name"].endswith("(10 servings)")
    assert copy["external_url"] == "https://example.com/r" and copy["site_name"] == "Example" and copy["author"] == "Ann"
