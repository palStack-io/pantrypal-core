"""
Import a recipe from a link (catch-up Task 9; ported from pantrypal_premium 6d1214c without AI).

recipe-scrapers reads 500+ sites, and any page that publishes schema.org Recipe data. A page it cannot read answers
"add it by hand"; Core never sends a page to an AI service.

Returns a RecipeDraft-compatible preview, not saved until the person confirms it with POST /api/recipes.
"""
import re
import logging
from typing import Any, Dict



logger = logging.getLogger(__name__)


def _scraper_to_dict(scraper) -> dict:
    """Convert a recipe_scrapers scraper object to the structured ingredient dict format."""
    raw_ingredients = []
    try:
        raw_ingredients = scraper.ingredients()
    except Exception:
        pass

    ingredients = [
        {"quantity": None, "unit": None, "item": line.strip(), "notes": None, "scalable": True}
        for line in raw_ingredients if line.strip()
    ]

    instructions = []
    try:
        instructions = scraper.instructions_list()
    except Exception:
        try:
            instructions = [scraper.instructions()]
        except Exception:
            pass

    # Some sites' structured data puts every step in a single HowToStep
    # instead of one entry per step, so instructions_list() legitimately
    # returns one giant blob ("...Set aside.2. Heat the oil...3. ...") with
    # no space before the next number — split on it when at least two such
    # markers are present, rather than showing the user one wall of text.
    if len(instructions) == 1 and len(re.findall(r'\d+\.\s', instructions[0])) >= 2:
        parts = re.split(r'(?<=[.!?])\s*(?=\d+\.\s)', instructions[0])
        cleaned = [re.sub(r'^\d+\.\s*', '', p).strip() for p in parts]
        if len(cleaned) > 1 and all(cleaned):
            instructions = cleaned

    servings = 4
    try:
        raw = scraper.yields() or ""
        digits = re.findall(r"\d+", raw)
        if digits:
            servings = int(digits[0])
    except Exception:
        pass

    prep_time = 0
    cook_time = 0
    try:
        total = scraper.total_time() or 0
        cook_time = scraper.cook_time() or 0
        prep_time = max(0, total - cook_time)
    except Exception:
        pass

    def _safe(fn):
        try:
            return fn() if callable(fn) else fn
        except Exception:
            return None

    author = _safe(scraper.author)
    if isinstance(author, list):
        author = ", ".join(a for a in author if a) or None

    return {
        "name": _safe(scraper.title) or "Imported Recipe",
        "description": _safe(scraper.description) or "",
        "ingredients": ingredients,
        "instructions": instructions,
        "prep_time": prep_time,
        "cook_time": cook_time,
        "servings": servings,
        "difficulty": "Medium",
        "cuisine": _safe(scraper.cuisine) or "",
        "tags": [],
        "nutrition": None,
        "source": "url_import",
        "via": "scraper",
        "source_image_url": _safe(scraper.image),
        "source_url": _safe(scraper.canonical_url),
        "author": author,
        "site_name": _safe(scraper.site_name),
    }




class UnreadablePage(ValueError):
    """The page had no recipe the parser could read. Core has no AI fallback: the person adds it by hand."""


UNREADABLE = "We could not read a recipe on that page. You can add it by hand."


async def import_from_url(url: str) -> dict:
    """
    Read a recipe from a web page. Returns a draft (a preview: nothing is saved until the person confirms it).

    Ported from pantrypal_premium 6d1214c without the AI fallback and the social-post path: a TikTok, YouTube or
    Instagram link is fetched like any page. The page is fetched once, through the SSRF guard (url_safety), and handed
    to the parser; recipe-scrapers never fetches anything itself. Nothing else leaves this server.
    """
    from .url_safety import UnsafeURL, fetch_public_html

    try:
        html, final_url = await fetch_public_html(url)
    except UnsafeURL:
        raise
    except Exception as e:
        logger.info("Recipe page fetch failed (%s): %s", type(e).__name__, e)
        raise ValueError("Could not fetch that page.")

    # recipe-scrapers 15 with supported_only=False also reads the page's own schema.org Recipe JSON-LD, which most
    # recipe blogs publish for search engines even when there is no dedicated scraper for the site.
    try:
        from recipe_scrapers import scrape_html
        options: Dict[str, Any] = {"supported_only": False}
        scraper = scrape_html(html, org_url=final_url, **options)
        draft = _scraper_to_dict(scraper)
        draft["instructions"] = [step for step in draft["instructions"] if str(step).strip()]
        draft["ingredients"] = [ing for ing in draft["ingredients"] if str(ing).strip()]
        if len(draft.get("source_url") or "") > 500:   # the saved link holds 500 characters
            draft["source_url"] = None
        # A roundup post can "succeed" with a Recipe stub that has no ingredients or steps: that is not a recipe.
        if draft["ingredients"] and draft["instructions"]:
            return draft
    except Exception:
        pass
    raise UnreadablePage(UNREADABLE)
