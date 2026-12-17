"""Pantry pictures: an item gets the right picture, or none. A wrong picture is worse than none."""
import pytest

from app import pictures as P


@pytest.mark.parametrize("name,key", [
    # the traps a naive "contains" falls into
    ("Chicken salad", "chicken_salad"),
    ("Peanut Butter", "peanut_butter"),
    ("Butternut squash", "squash"),
    ("Cream cheese", "cream_cheese"),
    ("Coconut milk", "coconut_milk"),
    ("Eggplant", "eggplant"),
    ("Eggs", "eggs"),
    ("Ice cream", "ice_cream"),
    # caught on the demo's 96 items (2026-11-29): FoodKeeper keywords and state words led these astray
    ("Lemons", "lemon"),
    ("Limes", "lime"),
    ("Spinach", "greens"),
    ("Apple Cider Vinegar", "vinegar"),
    ("Jasmine Rice", "rice"),
    ("Rice (Bulk)", "rice"),
    ("Chicken Tenders", "chicken_nuggets_patties"),
    ("Corn", "corn_on_the_cob"),
    ("Salsa", "salsa"),
    ("Smoked Salmon", "fatty_fish"),
    # 2026-11-29: "smoked paprika has wrong image" (it fell back to the mixed-spices picture)
    ("Smoked Paprika", "smoked_paprika"),
    ("Paprika", "paprika"),
    ("Red Pepper Flakes", "red_pepper_flakes"),
    ("Chili Flakes", "red_pepper_flakes"),
    ("Turmeric", "turmeric"),
    ("Italian Seasoning", "italian_seasoning"),
    # plurals and case
    ("Avocado", "avocados"),
    ("BANANAS", "bananas"),
    ("Chicken Thighs", "chicken_parts"),
    # the head noun wins a tie
    ("Chocolate milk", "milk"),
    # Spanish names and accents
    ("Leche", "milk"),
    ("Huevos", "eggs"),
])
def test_names_find_their_picture(name, key):
    assert P.picture_key(name) == key, (name, P.picture_key(name))


@pytest.mark.parametrize("name", ["", "Thing", "Misc", "Fresh", "Box 3"])
def test_no_match_is_none(name):
    assert P.picture_key(name) is None


def test_a_foodkeeper_id_wins_over_the_name():
    eggs = next(i for i in P.catalog()["items"] if i["key"] == "eggs")
    assert P.picture_key("Something else entirely", eggs["foodkeeper_ids"][0]) == "eggs"


def test_every_key_is_unique_and_slug_shaped():
    keys = [i["key"] for i in P.catalog()["items"]]
    assert len(keys) == len(set(keys))
    assert all(k and k == k.lower() and " " not in k for k in keys)


def test_a_withheld_picture_gives_none():
    # macadamias never drew right (2026-11-29, again in v2 2026-12-14): its card draws the category icon instead
    assert P.picture_key("Macadamias") is None
    # quail was withheld in v1 and has a reviewed picture in v2
    assert P.picture_key("Quail") == "quail"


def test_every_shipped_key_has_both_pictures():
    from pathlib import Path
    root = Path(__file__).resolve().parents[2] / "web-ui" / "public" / "pictures" / "v1"
    if not root.exists():
        return
    withheld = set(P.catalog().get("withheld", []))
    for item in P.catalog()["items"]:
        if item["key"] in withheld:
            continue
        for style in ("cream", "tint"):
            assert (root / style / f"{item['key']}.webp").exists(), (style, item["key"])


# ── "Wrong picture" and the household's own photo, through Core's test client ────────────────────────────────────
# Ported from pantrypal_premium 6d1214c tests/test_pictures.py, without the pantry cases (Core has one household).
from pydantic import ValidationError  # noqa: E402

from app.models import PictureReportDB  # noqa: E402
from app.routes import items as R  # noqa: E402


def _add(client, name="Eggs"):
    return client.post("/items", json={"name": name, "category": "Dairy", "location": "Fridge", "quantity": 1}).json()["id"]


def test_items_carry_their_picture_key(client):
    _add(client, "Peanut Butter")
    assert client.get("/items").json()[0]["picture_key"] == "peanut_butter"


def test_wrong_picture_hides_it_for_this_item_and_keeps_a_report(client, session_factory):
    iid = _add(client)
    out = client.post(f"/items/{iid}/picture-report", json={"reason": "not_this_item"}).json()
    assert out["picture_key"] is None and out["picture_hidden"] is True
    rep = session_factory().query(PictureReportDB).one()
    assert (rep.name, rep.picture_key, rep.reason) == ("Eggs", "eggs", "not_this_item")
    assert client.delete(f"/items/{iid}/picture-report").json()["picture_key"] == "eggs"
    assert client.post("/items/999999/picture-report", json={"reason": "looks_off"}).status_code == 404


def test_the_photo_route_only_takes_our_own_photo_path(client):
    iid = _add(client)
    out = client.put(f"/items/{iid}/photo", json={"image_url": f"/api/images/item/{iid}?v=123"}).json()
    assert out["image_url"] == f"/api/images/item/{iid}?v=123"
    for bad in ("https://evil.example/x.png", "/api/images/view/x/u/r.webp", "javascript:alert(1)",
                f"/api/images/item/{iid}\n<script>"):
        with pytest.raises(ValidationError):
            R.ItemPhoto(image_url=bad)
    assert client.put(f"/items/{iid}/photo", json={"image_url": None}).json()["image_url"] is None


def test_the_add_form_preview_gets_the_picture_a_saved_item_would(client):
    assert client.get("/items/picture-key", params={"name": "Peanut Butter"}).json() == {"picture_key": "peanut_butter"}
    assert client.get("/items/picture-key", params={"name": "  "}).json() == {"picture_key": None}
    for name, fk in (("Greek yogurt", 33), ("Store bread", None)):
        params = {"name": name, **({"foodkeeper_id": fk} if fk else {})}
        assert client.get("/items/picture-key", params=params).json()["picture_key"] == P.picture_key(name, fk)


def test_every_item_has_a_shipped_picture():
    """v4 (2026-12-17): every catalogue item that is not withheld has its file, and nothing else ships."""
    from pathlib import Path
    root = Path(__file__).resolve().parents[2] / "web-ui" / "public" / "pictures" / "v4"
    if not root.is_dir():
        pytest.skip("web-ui not next to inventory-service in this checkout")
    cat = P.catalog()
    expected = {i["key"] for i in cat["items"]} - set(cat["withheld"])
    shipped = {f.stem for f in root.glob("*.webp")}
    assert expected - shipped == set(), "items with no picture"
    assert shipped - expected == set(), "pictures with no item"


@pytest.mark.parametrize("name,fk,key", [
    # FoodKeeper 256 covers lemons, limes, oranges...: a date estimate must not turn a lemon back into the citrus picture
    ("Organic Lemons", 256, "lemon"),
    ("Lemons", 256, "lemon"),
    ("Limes", 256, "lime"),
    ("Navel oranges", 256, "citrus_fruit"),
    ("Clementines", 256, "citrus_fruit"),
])
def test_a_shared_foodkeeper_row_does_not_hide_a_named_food(name, fk, key):
    assert P.picture_key(name, fk) == key


# ── 2026-12-16 picture check (Harun: "minced beef is a slab") ───────────────────────────────────────────────────
@pytest.mark.parametrize("name,key", [
    # minced meat is not a steak or a chop
    ("Chicken Breast", "chicken_breast"), ("Boneless skinless chicken breasts", "chicken_breast"),
    ("Minced beef", "ground_beef"), ("Ground Beef 80/20", "ground_beef"), ("Ground pork", "ground_pork"),
    ("Minced lamb", "ground_lamb"), ("Pork belly", "pork_belly"), ("Beef steak", "beef"), ("Burger patties", "burger_patties"),
    ("Tuna steak", "tuna_steak"), ("Canned tuna", "tuna"),
    # dried, baked and green beans are not pea pods
    ("Black beans", "black_beans"), ("Kidney beans", "kidney_beans"), ("Chickpeas", "chickpeas"), ("Beans", "beans"),
    ("Green beans", "green_beans"), ("Baked beans", "baked_beans"), ("Coffee beans", "coffee"), ("Frozen peas", "peas"),
    # foods that borrowed a neighbour's picture
    ("Lime", "lime"), ("Orange", "citrus_fruit"), ("Spaghetti", "spaghetti"), ("Parmesan", "parmesan"),
    ("Mozzarella", "mozzarella"), ("Egg whites", "egg_substitutes"), ("Fish sauce", "fish_sauce"),
    ("Canned tomatoes", "canned_tomatoes"), ("Hot dog buns", "hot_dog_buns"), ("Hot dogs", "hot_dogs"),
    ("Dried cranberries", "dried_cranberries"), ("Chicken stock", "chicken_broth_stock_consomm"),
    # one potato is the same food as two
    ("Potato", "potatoes"), ("Tomato", "tomatoes"), ("Sweet potato", "yams_sweet_potatoes"), ("Radish", "radishes"),
    ("Peach", "peaches_nectarines_plums_pears_sapote"), ("Mangoes", "papaya_mango_feijoa_passionfruit_casaha_melon"),
    ("Quiches", "quiche"), ("Cheeses", "cheese"),
    # a product made FROM a potato is not a potato
    ("Potato starch", "cornstarch"), ("Tomato puree", "tomato_sauce"),
])
def test_everyday_names_do_not_borrow_another_foods_picture(name, key):
    assert P.picture_key(name) == key, (name, P.picture_key(name))


@pytest.mark.parametrize("name,fk,key", [
    ("Chicken Breast", 116, "chicken_breast"), ("Chicken thighs", 116, "chicken_parts"),
    ("Lean ground beef 1 lb", 43, "ground_beef"), ("Something minced", 43, "ground_beef"), ("Ribeye", 34, "beef"),
    ("Organic black beans", 333, "black_beans"), ("Store beans", 333, "beans"),
    ("Grated parmesan", 4, "parmesan"), ("Barilla spaghetti", 335, "spaghetti"), ("Sharp cheddar", 3, "cheese"),
])
def test_a_shared_row_gives_way_to_a_food_with_its_own_picture(name, fk, key):
    assert P.picture_key(name, fk) == key


# ── 2026-12-17 team review (tortilla chips were potato crisps; canned and frozen vegetables shared one sack) ────────
@pytest.mark.parametrize("name,key", [
    ("Tortilla Chips", "tortilla_chips"), ("Tortilla chips", "tortilla_chips"), ("Potato chips", "potato_chips"),
    ("Crisps", "potato_chips"),
    ("Canned Vegetables Assorted", "canned_vegetables"), ("Canned assorted vegetables", "canned_vegetables"),
    ("Canned mixed vegetables", "canned_vegetables"), ("Tinned vegetables", "canned_vegetables"),
    ("Frozen Vegetables Mix", "frozen_mixed_vegetables"), ("Frozen mixed vegetables", "frozen_mixed_vegetables"),
    ("Mixed vegetables", "frozen_mixed_vegetables"), ("Vegetales mixtos congelados", "frozen_mixed_vegetables"),
    ("Vegetables", "vegetables"), ("Frozen peas", "peas"), ("Frozen shrimp", "shrimp_crayfish"),
])
def test_team_review_names_get_their_own_picture(name, key):
    assert P.picture_key(name) == key, (name, P.picture_key(name))


def test_frozen_vegetables_foodkeeper_row_shows_the_frozen_mix():
    # FoodKeeper 331 is "Vegetables" in the Frozen category (365 is baby food)
    assert P.picture_key("Store vegetables", 331) == "frozen_mixed_vegetables"
    assert P.picture_key("Canned vegetables", 331) == "canned_vegetables"


def test_older_sets_have_every_new_key():
    """Phones still ask for v2 and v3 (and v1 cream/tint): a key added later must exist there too, or the card is blank."""
    from pathlib import Path
    pics = Path(__file__).resolve().parents[2] / "web-ui" / "public" / "pictures"
    if not pics.is_dir():
        pytest.skip("web-ui not next to inventory-service in this checkout")
    for key in ("tortilla_chips", "canned_vegetables", "frozen_mixed_vegetables"):
        for folder in ("v2", "v3", "v4", "v1/cream", "v1/tint"):
            assert (pics / folder / f"{key}.webp").exists(), (folder, key)
