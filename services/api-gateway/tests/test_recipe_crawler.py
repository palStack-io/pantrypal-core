"""
Tests for the pure _scraper_to_dict conversion in app.services.recipe_crawler.
Uses a minimal fake scraper object — no network, no recipe_scrapers dependency.

Run with:
    cd services/api-gateway
    DATABASE_URL="postgresql://test:test@localhost:5432/test" \
      python -m pytest tests/test_recipe_crawler.py -v -p no:asyncio
"""
import sys
import os

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app.services.recipe_crawler import _scraper_to_dict


class _FakeScraper:
    def __init__(self, title="Pasta", description="A pasta dish",
                 ingredients=None, instructions=None, yields_str="4 servings",
                 total_time=30, cook_time=20, cuisine="Italian"):
        self._title = title
        self._description = description
        self._ingredients = ingredients or ["1 cup flour", "2 eggs"]
        self._instructions = instructions or ["Mix", "Cook"]
        self._yields = yields_str
        self._total_time = total_time
        self._cook_time = cook_time
        self._cuisine = cuisine

    def title(self):
        return self._title

    def description(self):
        return self._description

    def ingredients(self):
        return self._ingredients

    def instructions_list(self):
        return self._instructions

    def yields(self):
        return self._yields

    def total_time(self):
        return self._total_time

    def cook_time(self):
        return self._cook_time

    def cuisine(self):
        return self._cuisine

    # Attribution/image methods — AbstractScraper defines all of these, so
    # every real scraper has them (possibly raising NotImplementedError,
    # which _scraper_to_dict's _safe() swallows).
    def author(self):
        return "Test Author"

    def site_name(self):
        return "Test Kitchen"

    def canonical_url(self):
        return "https://example.com/pasta"

    def image(self):
        return "https://example.com/pasta.jpg"


def test_scraper_to_dict_includes_via_scraper():
    result = _scraper_to_dict(_FakeScraper())
    assert result["via"] == "scraper"


def test_scraper_to_dict_still_has_existing_fields():
    result = _scraper_to_dict(_FakeScraper(title="Tacos"))
    assert result["name"] == "Tacos"
    assert result["source"] == "url_import"
    assert result["servings"] == 4


def test_scraper_to_dict_captures_attribution_and_image():
    result = _scraper_to_dict(_FakeScraper())
    assert result["author"] == "Test Author"
    assert result["site_name"] == "Test Kitchen"
    assert result["source_url"] == "https://example.com/pasta"
    assert result["source_image_url"] == "https://example.com/pasta.jpg"


def test_scraper_to_dict_joins_author_list():
    class _MultiAuthor(_FakeScraper):
        def author(self):
            return ["Alice", "Bob"]

    result = _scraper_to_dict(_MultiAuthor())
    assert result["author"] == "Alice, Bob"


def test_scraper_to_dict_splits_single_blob_numbered_instructions():
    # halfbakedharvest.com: instructions_list() returns ONE string with all
    # steps concatenated, no space before the next number
    # ("...toss well. Set aside.2. Heat the oil...").
    class _BlobInstructions(_FakeScraper):
        def instructions_list(self):
            return ["1. Mix the batter well.2. Heat the pan until hot.3. Cook for five minutes."]

    result = _scraper_to_dict(_BlobInstructions())
    assert result["instructions"] == [
        "Mix the batter well.",
        "Heat the pan until hot.",
        "Cook for five minutes.",
    ]


def test_scraper_to_dict_leaves_real_single_step_alone():
    class _OneStep(_FakeScraper):
        def instructions_list(self):
            return ["Combine everything in a bowl and serve."]

    result = _scraper_to_dict(_OneStep())
    assert result["instructions"] == ["Combine everything in a bowl and serve."]


# ── Core: no AI fallback, no social-post path (catch-up Task 9) ──────────────

RECIPE_PAGE = """<html><head><script type="application/ld+json">
{"@context": "https://schema.org", "@type": "Recipe", "name": "Lentil soup",
 "recipeIngredient": ["1 cup red lentils", "1 onion"], "recipeInstructions": ["Rinse.", "Simmer 20 minutes."],
 "recipeYield": "4", "author": {"@type": "Person", "name": "Ann"}}
</script></head><body><h1>Lentil soup</h1></body></html>"""


def _fake_fetch(monkeypatch, html, final="https://example.com/soup"):
    from app.services import url_safety
    calls = []

    async def fetch(url, timeout=10.0):
        calls.append(url)
        return html, final
    monkeypatch.setattr(url_safety, "fetch_public_html", fetch)
    return calls


def test_a_page_with_recipe_data_is_read(monkeypatch):
    import asyncio
    from app.services.recipe_crawler import import_from_url
    _fake_fetch(monkeypatch, RECIPE_PAGE)
    draft = asyncio.run(import_from_url("https://example.com/soup"))
    assert draft["name"] == "Lentil soup" and len(draft["ingredients"]) == 2 and draft["instructions"]


def test_import_url_has_no_ai_fallback(monkeypatch):
    """An unreadable page is the 'add it by hand' answer, and nothing but the one guarded fetch leaves the process."""
    import asyncio
    import httpx
    import pytest
    from app.services.recipe_crawler import UNREADABLE, UnreadablePage, import_from_url

    def no_network(*a, **k):
        raise AssertionError("a request left the process")
    monkeypatch.setattr(httpx.AsyncClient, "send", no_network)
    calls = _fake_fetch(monkeypatch, "<html><body><p>Just a blog post, no recipe.</p></body></html>")
    with pytest.raises(UnreadablePage) as e:
        asyncio.run(import_from_url("https://example.com/post"))
    assert str(e.value) == UNREADABLE and calls == ["https://example.com/post"]
    import app.services.recipe_crawler as crawler
    assert not hasattr(crawler, "_clean_text") and "llm" not in open(crawler.__file__).read().lower()


def test_social_links_are_treated_as_plain_pages(monkeypatch):
    import asyncio
    import pytest
    from app.services.recipe_crawler import UnreadablePage, import_from_url
    calls = _fake_fetch(monkeypatch, "<html><body>video page</body></html>", final="https://www.tiktok.com/@a/video/1")
    with pytest.raises(UnreadablePage):
        asyncio.run(import_from_url("https://www.tiktok.com/@a/video/1"))
    assert calls == ["https://www.tiktok.com/@a/video/1"]
