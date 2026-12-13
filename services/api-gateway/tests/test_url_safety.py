"""
SSRF guard for user-supplied URLs, and the URL-import LLM gate.

No network: address checks use literal IPs, and fetches go through an
httpx.MockTransport.

Run with:
    cd services/api-gateway
    python -m pytest tests/test_url_safety.py -v -p no:asyncio
"""
import asyncio
import ipaddress
import os
import sys

import httpx
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))



def _mods():
    # Imported per test, not at module load: other suites purge/reload app.*
    # modules, and a monkeypatch on a stale module object silently misses.
    from app.services import recipe_crawler, url_safety
    return recipe_crawler, url_safety


@pytest.mark.parametrize("url", [
    "http://127.0.0.1/",
    "http://localhost/",
    "http://10.0.0.5/",
    "http://192.168.1.10:8888/",
    "http://100.101.102.103/",        # CGNAT (some VPNs) — is_private misses this
    "http://169.254.169.254/latest/",  # cloud metadata
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",      # IPv6-mapped loopback
    "http://[::ffff:10.0.0.5]/",       # IPv6-mapped private
    "http://[fe80::1]/",               # IPv6 link-local
    "http://0.0.0.0/",
    "ftp://93.184.216.34/",
    "file:///etc/passwd",
    "not a url",
])
def test_rejects_non_public(url):
    recipe_crawler, url_safety = _mods()
    assert url_safety.is_public_http_url(url) is False


def test_accepts_public_ip():
    recipe_crawler, url_safety = _mods()
    assert url_safety.is_public_http_url("https://93.184.216.34/recipe") is True


def _patch_client(monkeypatch, handler):
    recipe_crawler, url_safety = _mods()
    real = httpx.AsyncClient

    def factory(*a, **kw):
        kw["transport"] = httpx.MockTransport(handler)
        return real(*a, **kw)

    monkeypatch.setattr(url_safety.httpx, "AsyncClient", factory)


def test_redirect_to_private_address_is_refused(monkeypatch):
    recipe_crawler, url_safety = _mods()
    def handler(request):
        return httpx.Response(302, headers={"location": "http://127.0.0.1:8000/admin"})

    _patch_client(monkeypatch, handler)
    with pytest.raises(url_safety.UnsafeURL):
        asyncio.run(url_safety.fetch_public_html("https://93.184.216.34/r"))


def test_follows_public_redirect(monkeypatch):
    recipe_crawler, url_safety = _mods()
    def handler(request):
        if request.url.path == "/r":
            return httpx.Response(301, headers={"location": "/final"})
        return httpx.Response(200, text="<html>ok</html>")

    _patch_client(monkeypatch, handler)
    html, final = asyncio.run(url_safety.fetch_public_html("https://93.184.216.34/r"))
    assert "ok" in html and final.endswith("/final")


NOT_A_RECIPE = "<html><body><h1>Ten best soups</h1><p>A listicle.</p></body></html>"


def _fake_fetch(html):
    async def fetch(url, timeout=10.0):
        return html, url
    return fetch


JSONLD_RECIPE = """<html><head><title>Tomato soup</title>
<script type="application/ld+json">{"@context": "https://schema.org", "@type": "Recipe",
 "name": "Tomato soup", "recipeYield": "4",
 "recipeIngredient": ["4 tomatoes", "1 onion"],
 "recipeInstructions": [{"@type": "HowToStep", "text": "Chop."}, {"@type": "HowToStep", "text": "Simmer."}]}
</script></head><body></body></html>"""


def test_structured_recipe_pages_are_read(monkeypatch):
    recipe_crawler, url_safety = _mods()
    monkeypatch.setattr(url_safety, "fetch_public_html", _fake_fetch(JSONLD_RECIPE))
    draft = asyncio.run(recipe_crawler.import_from_url("https://example.com/soup"))
    assert draft["via"] == "scraper"
    assert draft["name"] == "Tomato soup"
    assert len(draft["ingredients"]) == 2


def test_unsafe_url_is_refused_before_any_parsing():
    recipe_crawler, url_safety = _mods()
    with pytest.raises(url_safety.UnsafeURL):
        asyncio.run(recipe_crawler.import_from_url("http://127.0.0.1:8001/items"))


def test_structured_page_parses_without_deprecated_recipe_scrapers_options(monkeypatch):
    # recipe-scrapers 15 deprecated wild_mode (DeprecationWarning, to be removed).
    # The parser's exceptions are swallowed into "add it by hand", so a removed
    # option would silently turn every import of an unlisted site into that
    # answer. Fail here instead.
    import warnings
    recipe_crawler, url_safety = _mods()
    monkeypatch.setattr(url_safety, "fetch_public_html", _fake_fetch(JSONLD_RECIPE))
    with warnings.catch_warnings():
        warnings.simplefilter("error", DeprecationWarning)
        draft = asyncio.run(recipe_crawler.import_from_url("https://example.com/soup"))
    assert draft["via"] == "scraper" and len(draft["instructions"]) == 2


# ── Chrome-like retry when the plain fetch is blocked ──────────────────────

def _status_handler(status):
    def handler(request):
        return httpx.Response(status, text="no")
    return handler


def test_blocked_fetch_is_retried_like_chrome(monkeypatch):
    recipe_crawler, url_safety = _mods()
    _patch_client(monkeypatch, _status_handler(403))
    seen = {}

    async def chrome(url, timeout):
        seen["url"] = url
        return "<html>recipe</html>", url + "/final"

    monkeypatch.setattr(url_safety, "_fetch_like_chrome", chrome)
    html, final = asyncio.run(url_safety.fetch_public_html("https://93.184.216.34/r"))
    assert html == "<html>recipe</html>" and final.endswith("/final")
    assert seen["url"] == "https://93.184.216.34/r"  # retried from the start, every hop re-checked


@pytest.mark.parametrize("status", [404, 500])
def test_a_real_error_is_not_retried(monkeypatch, status):
    recipe_crawler, url_safety = _mods()
    _patch_client(monkeypatch, _status_handler(status))

    async def chrome(url, timeout):
        raise AssertionError("must not retry a page's real answer")

    monkeypatch.setattr(url_safety, "_fetch_like_chrome", chrome)
    with pytest.raises(httpx.HTTPStatusError):
        asyncio.run(url_safety.fetch_public_html("https://93.184.216.34/r"))


def test_failed_retry_raises_the_plain_error(monkeypatch):
    recipe_crawler, url_safety = _mods()
    _patch_client(monkeypatch, _status_handler(429))

    async def chrome(url, timeout):
        raise ValueError("The page answered 403.")

    monkeypatch.setattr(url_safety, "_fetch_like_chrome", chrome)
    with pytest.raises(httpx.HTTPStatusError) as err:
        asyncio.run(url_safety.fetch_public_html("https://93.184.216.34/r"))
    assert err.value.response.status_code == 429


class _FakeCurlResponse:
    def __init__(self, status, headers=None, body=b"", primary_ip="93.184.216.34"):
        self.status_code = status
        self.headers = headers or {}
        self.encoding = "utf-8"
        self._body = body
        self.primary_ip = primary_ip   # the address curl connected to

    async def aiter_content(self):
        yield self._body

    async def aclose(self):
        pass


def _patch_curl(monkeypatch, answers):
    """answers: {url: _FakeCurlResponse}. Records every URL requested."""
    import curl_cffi.requests as cr
    asked = []
    pinned = []

    class FakeSession:
        def __init__(self, impersonate=None, timeout=None, curl_options=None, trust_env=True):
            assert impersonate == "chrome" and trust_env is False
            from curl_cffi import CurlOpt
            pinned.append(curl_options[CurlOpt.RESOLVE][0])   # every hop is pinned to its checked address
            assert curl_options[CurlOpt.HTTP_CONTENT_DECODING] == 0   # we inflate, under the cap

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def request(self, method, url, allow_redirects=None, stream=None, accept_encoding=None, headers=None):
            assert allow_redirects is False  # we follow redirects ourselves
            assert accept_encoding == "gzip, deflate"  # what _read_capped can inflate under the cap
            asked.append(url)
            return answers[url]

    monkeypatch.setattr(cr, "AsyncSession", FakeSession)
    return asked


def test_chrome_fetch_follows_a_public_redirect(monkeypatch):
    recipe_crawler, url_safety = _mods()
    asked = _patch_curl(monkeypatch, {
        "https://93.184.216.34/r": _FakeCurlResponse(301, {"location": "/final"}),
        "https://93.184.216.34/final": _FakeCurlResponse(200, body=b"<html>ok</html>"),
    })
    html, final = asyncio.run(url_safety._fetch_like_chrome("https://93.184.216.34/r", 10.0))
    assert "ok" in html and final.endswith("/final") and len(asked) == 2


def test_chrome_retry_refuses_a_redirect_to_a_private_address(monkeypatch):
    recipe_crawler, url_safety = _mods()
    _patch_client(monkeypatch, _status_handler(403))
    asked = _patch_curl(monkeypatch, {
        "https://93.184.216.34/r": _FakeCurlResponse(302, {"location": "http://127.0.0.1:8000/admin"}),
    })
    with pytest.raises(url_safety.UnsafeURL):
        asyncio.run(url_safety.fetch_public_html("https://93.184.216.34/r"))
    assert asked == ["https://93.184.216.34/r"]  # the private address was never requested


def test_chrome_fetch_keeps_the_size_cap(monkeypatch):
    recipe_crawler, url_safety = _mods()
    _patch_curl(monkeypatch, {
        "https://93.184.216.34/r": _FakeCurlResponse(200, body=b"x" * (url_safety.MAX_BYTES + 1)),
    })
    with pytest.raises(ValueError, match="too large"):
        asyncio.run(url_safety._fetch_like_chrome("https://93.184.216.34/r", 10.0))



# ── Pinned connections, translated IPv6, deadline, compressed answers (Core review, 2026-12-13) ─────────────────

@pytest.mark.parametrize("ip", ["::ffff:10.0.0.1", "64:ff9b::a00:1", "2002:a00:1::1", "2001:0:a00:1::1"])
def test_ipv6_forms_carrying_ipv4_are_refused(ip):
    recipe_crawler, url_safety = _mods()
    assert url_safety._address_ok(ipaddress.ip_address(ip)) is False


def test_the_plain_fetch_connects_to_the_checked_address(monkeypatch):
    recipe_crawler, url_safety = _mods()
    seen = {}
    monkeypatch.setattr(url_safety.socket, "getaddrinfo", lambda h, p, **k: [(0, 0, 0, "", ("93.184.216.34", p))])

    def handler(request):
        seen["host"], seen["url"] = request.headers["host"], str(request.url)
        seen["sni"] = request.extensions.get("sni_hostname")
        return httpx.Response(200, text="<html>ok</html>")
    _patch_client(monkeypatch, handler)
    asyncio.run(url_safety.fetch_public_html("https://recipes.example/soup"))
    assert seen == {"host": "recipes.example", "url": "https://93.184.216.34/soup", "sni": "recipes.example"}


def test_a_name_with_one_private_answer_is_refused(monkeypatch):
    recipe_crawler, url_safety = _mods()
    monkeypatch.setattr(url_safety.socket, "getaddrinfo", lambda h, p, **k: [
        (0, 0, 0, "", ("93.184.216.34", p)), (0, 0, 0, "", ("10.0.0.5", p))])
    with pytest.raises(url_safety.UnsafeURL):
        asyncio.run(url_safety.fetch_public_html("https://mixed.example/"))


def test_a_compressed_answer_cannot_grow_past_the_cap():
    recipe_crawler, url_safety = _mods()
    import gzip
    bomb = gzip.compress(b"a" * (url_safety.MAX_BYTES + 10))

    async def chunks():
        yield bomb
    with pytest.raises(ValueError):
        asyncio.run(url_safety._read_capped(chunks(), "gzip"))
    with pytest.raises(ValueError):
        asyncio.run(url_safety._read_capped(chunks(), "br"))


def test_a_small_gzip_page_reads():
    recipe_crawler, url_safety = _mods()
    import gzip

    async def chunks():
        yield gzip.compress(b"<html>soup</html>")
    assert asyncio.run(url_safety._read_capped(chunks(), "gzip")) == b"<html>soup</html>"


def test_the_whole_fetch_has_one_deadline(monkeypatch):
    recipe_crawler, url_safety = _mods()

    async def slow(url, timeout):
        await asyncio.sleep(5)
    monkeypatch.setattr(url_safety, "_fetch_with_retry", slow)
    monkeypatch.setattr(url_safety, "TOTAL_DEADLINE", 0.05)
    with pytest.raises(ValueError, match="too long"):
        asyncio.run(url_safety.fetch_public_html("https://93.184.216.34/"))


@pytest.mark.parametrize("url", ["http://93.184.216.34:22/", "http://93.184.216.34:6379/", "http://93.184.216.34:0/",
                                 "http://exa_mple.com/", "http://exa%2Fmple.com/", "http://example.com./",
                                 "http://exa..mple.com/", "http://user@93.184.216.34/", "http://127.0.0.1\\@93.184.216.34/",
                                 "http://[2606:2800:220:1::1]/", "http://exa mple.com/"])
def test_odd_ports_and_odd_host_names_are_refused(url):
    recipe_crawler, url_safety = _mods()
    assert url_safety.is_public_http_url(url) is False


def test_an_international_name_is_resolved_as_its_ascii_form(monkeypatch):
    recipe_crawler, url_safety = _mods()
    asked = []
    monkeypatch.setattr(url_safety.socket, "getaddrinfo", lambda h, p, **k: asked.append(h) or [(0, 0, 0, "", ("93.184.216.34", p))])
    host, port, ip = url_safety._resolve_public("https://bücher.example/r")
    assert host == asked[0] == "xn--bcher-kva.example" and ip == "93.184.216.34"


@pytest.mark.parametrize("headers, message", [
    ({"content-type": "application/octet-stream"}, "not a web page"),
    ({"content-type": "text/html", "content-length": str(10 * 1024 * 1024)}, "too large"),
])
def test_an_answer_that_is_not_a_page_or_too_big_is_refused_before_reading(monkeypatch, headers, message):
    recipe_crawler, url_safety = _mods()
    _patch_client(monkeypatch, lambda request: httpx.Response(200, headers=headers, content=b"x"))
    with pytest.raises(ValueError, match=message):
        asyncio.run(url_safety.fetch_public_html("https://93.184.216.34/r"))


def test_an_unknown_charset_still_reads(monkeypatch):
    recipe_crawler, url_safety = _mods()
    _patch_client(monkeypatch, lambda request: httpx.Response(200, headers={"content-type": "text/html; charset=nonsense-9"}, content=b"<html>ok</html>"))
    html, _ = asyncio.run(url_safety.fetch_public_html("https://93.184.216.34/r"))
    assert "ok" in html



def test_the_chrome_retry_is_pinned_with_a_real_curl_list():
    """curl_cffi turns RESOLVE (not CONNECT_TO) into a curl list; a plain Python list for any other option fails at
    request time (found on the test stack: every retry failed)."""
    from curl_cffi import Curl, CurlOpt
    c = Curl()
    c.setopt(CurlOpt.RESOLVE, ["recipes.example:443:93.184.216.34"])
    c.close()



def test_curl_gets_the_rebuilt_url_and_refuses_an_unreported_address(monkeypatch):
    recipe_crawler, url_safety = _mods()
    assert url_safety._rebuilt("https://Recipes.Example:443/a?b=1#top", "recipes.example", 443) == "https://recipes.example/a?b=1"
    asked = _patch_curl(monkeypatch, {"https://93.184.216.34/r": _FakeCurlResponse(200, {"content-type": "text/html"}, b"<html>x</html>", primary_ip="")})
    with pytest.raises(url_safety.UnsafeURL):
        asyncio.run(url_safety._fetch_like_chrome("https://93.184.216.34/r", 5))
    assert asked == ["https://93.184.216.34/r"]


def test_the_retry_inflates_under_the_cap_itself(monkeypatch):
    """curl's decoding is off; a small gzip answer that would grow past the cap is stopped while inflating."""
    recipe_crawler, url_safety = _mods()
    import gzip
    bomb = gzip.compress(b"a" * (url_safety.MAX_BYTES * 20))
    _patch_curl(monkeypatch, {"https://93.184.216.34/r": _FakeCurlResponse(200, {"content-type": "text/html", "content-encoding": "gzip"}, bomb)})
    with pytest.raises(ValueError, match="too large"):
        asyncio.run(url_safety._fetch_like_chrome("https://93.184.216.34/r", 5))
