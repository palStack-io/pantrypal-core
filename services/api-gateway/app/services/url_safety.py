"""
SSRF guards for fetching user-supplied URLs (recipe URL import).

Anyone with an account can hand the gateway a URL
to fetch, so "only public internet addresses" has to hold for the URL they
typed AND for every redirect hop, not just the first request.

`is_global` rather than `is_private`: is_private misses 100.64.0.0/10 (CGNAT —
what some VPNs hand out to private machines) and a few other non-routable
ranges. `is_global` is the positive test we actually mean.

Not applied to Mealie/Tandoor sync, which legitimately points at
admin-configured self-hosted servers on a private LAN.

A site that refuses the plain fetch (401/403/429/503) is tried once more by
_fetch_like_chrome, through the same per-hop check. Measured in December 2026
against 51 popular recipe sites: 29 read with the plain fetch, 47 with the retry. Bot screens look at the TLS and HTTP/2
handshake, not only the User-Agent; curl_cffi reproduces Chrome's.

Known gap: DNS is resolved here and again by httpx (or curl) at connect time, so
a rebinding DNS server could still slip a private address in between. Closing
that needs connect-time pinning; this stops the direct and redirect cases.
"""
import ipaddress
import logging
import socket
from typing import AsyncIterator, Tuple
from urllib.parse import urljoin, urlparse

import httpx

MAX_REDIRECTS = 5
MAX_BYTES = 3 * 1024 * 1024  # recipe pages are HTML; nothing legitimate is bigger
# Same browser UA recipe-scrapers sends when it fetches itself (its HEADERS).
# Many recipe sites 403 anything that looks like a bot, and scrape_me() used
# this before fetching moved here — keep them identical so paid imports don't
# regress.
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:86.0) Gecko/20100101 Firefox/86.0"
# The answers a bot screen gives. Only these retry with the Chrome-like fetch;
# a 404 or a 500 is the page's real answer and is not retried.
BLOCKED_STATUSES = frozenset({401, 403, 429, 503})

logger = logging.getLogger(__name__)


class UnsafeURL(ValueError):
    """The URL (or a redirect it led to) isn't a public http(s) address."""


def is_public_http_url(url: str) -> bool:
    try:
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            return False
        infos = socket.getaddrinfo(parsed.hostname, parsed.port or None)
        if not infos:
            return False
        for _, _, _, _, sockaddr in infos:
            ip = ipaddress.ip_address(sockaddr[0])
            if not ip.is_global or ip.is_multicast:
                return False
        return True
    except Exception:
        return False


class _Blocked(Exception):
    """A hop answered with one of BLOCKED_STATUSES. Carries the error the caller
    sees if the retry cannot do better."""

    def __init__(self, error: Exception):
        super().__init__(str(error))
        self.error = error


async def _read_capped(chunks: AsyncIterator[bytes]) -> bytes:
    body = b""
    async for chunk in chunks:
        body += chunk
        if len(body) > MAX_BYTES:
            raise ValueError("That page is too large to import.")
    return body


async def fetch_public_html(url: str, timeout: float = 10.0) -> Tuple[str, str]:
    """
    GET a public http(s) URL, following redirects manually so every hop is
    checked. Returns (html, final_url). Raises UnsafeURL for a non-public
    target and httpx errors for network/HTTP failures.

    A blocked answer (BLOCKED_STATUSES) is retried from the start with the
    Chrome-like fetch. If that fails too, the plain fetch's error is raised, so
    callers see the same errors as before; UnsafeURL from either always wins.
    """
    try:
        return await _fetch_plain(url, timeout)
    except _Blocked as blocked:
        try:
            result = await _fetch_like_chrome(url, timeout)
        except UnsafeURL:
            raise
        except Exception as e:
            logger.info("Chrome-like retry did not help (%s): %s", type(e).__name__, e)
            raise blocked.error from None
        logger.info("Read a blocked page with the Chrome-like fetch (plain answer: %s)", blocked)
        return result


async def _fetch_plain(url: str, timeout: float) -> Tuple[str, str]:
    current = url
    async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client:
        for _ in range(MAX_REDIRECTS + 1):
            if not is_public_http_url(current):
                raise UnsafeURL("That address can't be imported — only public web pages are supported.")
            async with client.stream("GET", current, headers={"User-Agent": USER_AGENT}) as resp:
                if resp.is_redirect:
                    location = resp.headers.get("location")
                    if not location:
                        raise httpx.HTTPStatusError("Redirect without a Location", request=resp.request, response=resp)
                    current = urljoin(current, location)
                    continue
                if resp.status_code in BLOCKED_STATUSES:
                    try:
                        resp.raise_for_status()
                    except httpx.HTTPStatusError as e:
                        raise _Blocked(e) from None
                resp.raise_for_status()
                body = await _read_capped(resp.aiter_bytes())
                encoding = resp.encoding or "utf-8"
                return body.decode(encoding, errors="replace"), current
    raise ValueError("Too many redirects.")


async def _fetch_like_chrome(url: str, timeout: float) -> Tuple[str, str]:
    """The same hop-by-hop walk, with curl_cffi impersonating Chrome (its
    headers, TLS and HTTP/2 fingerprint; no User-Agent of ours)."""
    from curl_cffi.requests import AsyncSession

    current = url
    async with AsyncSession(impersonate="chrome", timeout=timeout) as session:
        for _ in range(MAX_REDIRECTS + 1):
            if not is_public_http_url(current):
                raise UnsafeURL("That address can't be imported — only public web pages are supported.")
            resp = await session.request("GET", current, allow_redirects=False, stream=True)
            try:
                status = resp.status_code
                if status in (301, 302, 303, 307, 308):
                    location = resp.headers.get("location")
                    if not location:
                        raise ValueError("Redirect without a Location")
                    current = urljoin(current, location)
                    continue
                if status >= 400:
                    raise ValueError(f"The page answered {status}.")
                body = await _read_capped(resp.aiter_content())
                return body.decode(resp.encoding or "utf-8", errors="replace"), current
            finally:
                await resp.aclose()
    raise ValueError("Too many redirects.")
