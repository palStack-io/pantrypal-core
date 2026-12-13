"""
Who gets protected when a shared pantry generates a recipe.

The rule under test is an asymmetry, and the asymmetry is the feature:
allergens union across the household because they are a hazard; dietary
choices stay personal because they are a preference. Everything here exists to
stop someone "simplifying" one side into the other.
"""
import pytest

from app.services.restrictions import effective_restrictions


def member(uid, name=None, dietary=None, allergens=None, cuisines=None, skill=None, mins=None):
    return {
        "user_id": uid, "display_name": name, "dietary": dietary,
        "allergens": allergens, "cuisines": cuisines,
        "skill_level": skill, "max_cook_time": mins,
    }


PRIYA = member("u-priya", "Priya Patel", dietary=["vegetarian"], allergens=["nuts"])
RAJ = member("u-raj", "Raj Patel", dietary=["keto"], allergens=["shellfish"])
MINA = member("u-mina", "Mina Patel")           # never opened the settings
HOUSEHOLD = [PRIYA, RAJ, MINA]


# --- the headline rule -------------------------------------------------------

def test_allergens_union_across_the_whole_household():
    """Raj generating must still avoid Priya's nuts."""
    r = effective_restrictions(HOUSEHOLD, "u-raj")
    assert r["allergens"] == ["nuts", "shellfish"]


def test_dietary_stays_personal():
    """Raj is keto; that must not make Priya's generations keto, nor his vegetarian."""
    assert effective_restrictions(HOUSEHOLD, "u-raj")["dietary"] == ["keto"]
    assert effective_restrictions(HOUSEHOLD, "u-priya")["dietary"] == ["vegetarian"]


def test_household_only_names_what_the_user_did_not_ask_for():
    """The UI needs to explain why 'no nuts' appeared for Raj."""
    r = effective_restrictions(HOUSEHOLD, "u-raj")
    assert r["household_only"] == ["nuts"]          # his own shellfish is not "household"
    assert r["allergen_sources"]["nuts"] == ["Priya Patel"]


def test_a_member_with_no_preferences_row_does_not_break_the_union():
    r = effective_restrictions(HOUSEHOLD, "u-mina")
    assert r["allergens"] == ["nuts", "shellfish"]  # protected by her housemates' entries
    assert r["dietary"] == []                       # she has stated none


# --- degenerate input --------------------------------------------------------

def test_solo_pantry_is_just_the_person():
    r = effective_restrictions([PRIYA], "u-priya")
    assert r["dietary"] == ["vegetarian"]
    assert r["allergens"] == ["nuts"]
    assert r["household_only"] == []


def test_no_members_at_all():
    r = effective_restrictions([], "u-priya")
    assert r == {
        "dietary": [], "allergens": [], "allergen_sources": {},
        "household_only": [], "cuisines": [], "skill_level": None, "max_cook_time": None,
    }


def test_acting_user_not_in_the_pantry_still_gets_the_household_allergens():
    """An admin or a stale session must not silently drop everyone's allergens."""
    r = effective_restrictions(HOUSEHOLD, "u-someone-else")
    assert r["allergens"] == ["nuts", "shellfish"]
    assert r["dietary"] == []


def test_nulls_and_junk_in_stored_json_are_tolerated():
    rows = [member("u1", "A", dietary=None, allergens=[None, 42, "  NUTS  ", ""])]
    r = effective_restrictions(rows, "u1")
    assert r["allergens"] == ["nuts"]               # trimmed, lowercased, junk dropped


def test_casing_and_whitespace_do_not_duplicate_an_allergen():
    rows = [member("u1", "A", allergens=["Nuts"]), member("u2", "B", allergens=["nuts "])]
    assert effective_restrictions(rows, "u1")["allergens"] == ["nuts"]


# --- ordering and shape the client relies on ---------------------------------

def test_allergens_are_sorted_so_the_ui_does_not_reshuffle():
    rows = [member("u1", "A", allergens=["shellfish", "dairy"]), member("u2", "B", allergens=["nuts"])]
    assert effective_restrictions(rows, "u1")["allergens"] == ["dairy", "nuts", "shellfish"]


def test_one_allergen_declared_by_two_people_lists_both():
    rows = [member("u1", "A", allergens=["nuts"]), member("u2", "B", allergens=["nuts"])]
    r = effective_restrictions(rows, "u3")
    assert r["allergen_sources"]["nuts"] == ["A", "B"]


def test_a_member_with_no_name_is_described_not_blank():
    rows = [member("u1", None, allergens=["nuts"])]
    assert effective_restrictions(rows, "u2")["allergen_sources"]["nuts"] == ["a housemate"]


@pytest.mark.parametrize("field,value", [
    ("cuisines", ["italian"]),
    ("skill_level", "beginner"),
    ("max_cook_time", 30),
])
def test_the_remaining_preferences_are_personal(field, value):
    mine = member("u1", "A", **{{"cuisines": "cuisines", "skill_level": "skill", "max_cook_time": "mins"}[field]: value})
    theirs = member("u2", "B", cuisines=["french"], skill="advanced", mins=5)
    r = effective_restrictions([mine, theirs], "u1")
    assert r[field] == (value if field != "cuisines" else ["italian"])
