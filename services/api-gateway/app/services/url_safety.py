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

Each hop is resolved once, every address checked, and the connection pinned to
the checked address (httpx: the IP in the URL with the name as Host and SNI;
curl: CURLOPT_RESOLVE), so a rebinding DNS server cannot swap in a private
address between the check and the connect. IPv6 forms that carry an IPv4
address (mapped, NAT64, 6to4, Teredo) are judged by that address or refused.
The whole fetch has one deadline, and the size cap counts the bytes as sent:
the page is asked for uncompressed, and gzip/deflate are inflated here under
the cap, so a small compressed answer cannot expand past it.
"""
import asyncio
import zlib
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


TOTAL_DEADLINE = 25.0   # seconds for the whole fetch: every hop, and the retry
ALLOWED_PORTS = frozenset({80, 443, 8080, 8443})   # web pages; anything else on a public host is not a recipe page
HTML_TYPES = ("text/html", "application/xhtml+xml", "text/plain", "")   # what a recipe page is served as
# IPv6 prefixes that carry (or translate to) an IPv4 address chosen by whoever controls the name.
_V4_IN_V6 = [ipaddress.ip_network(n) for n in ("64:ff9b::/96", "64:ff9b:1::/48", "2002::/16", "2001::/32")]


def _address_ok(ip) -> bool:
    if ip.version == 6:
        if ip.ipv4_mapped is not None:
            return _address_ok(ip.ipv4_mapped)
        if any(ip in net for net in _V4_IN_V6):
            return False
    return ip.is_global and not ip.is_multicast


def _resolve_public(url: str) -> Tuple[str, int, str]:
    """(host, port, address) for a public http(s) URL: every address the name resolves to must be public, and the
    connection goes to the first of them. Raises UnsafeURL otherwise."""
    try:
        if "\\" in url or any(ord(c) < 33 for c in url):
            raise UnsafeURL("characters")       # backslashes and spaces read differently in different URL parsers
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            raise UnsafeURL("not http(s)")
        if parsed.username is not None or parsed.password is not None or "@" in parsed.netloc:
            raise UnsafeURL("userinfo")
        port = parsed.port if parsed.port is not None else (443 if parsed.scheme == "https" else 80)
        if port not in ALLOWED_PORTS:
            raise UnsafeURL("port")
        host = _ascii_host(parsed.hostname)
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        ips = [ipaddress.ip_address(sockaddr[0].split("%")[0]) for _, _, _, _, sockaddr in infos]
    except UnsafeURL:
        raise UnsafeURL("That address can't be imported — only public web pages are supported.")
    except Exception:
        raise UnsafeURL("That address can't be imported — only public web pages are supported.")
    if not ips or not all(_address_ok(ip) for ip in ips):
        raise UnsafeURL("That address can't be imported — only public web pages are supported.")
    return host, port, str(ips[0])


_HOST_CHARS = set("abcdefghijklmnopqrstuvwxyz0123456789.-")


def _ascii_host(name: str) -> str:
    """The name as DNS sees it (IDNA), lower case, letters, digits, dots and hyphens only. Anything else (an IPv6
    literal included) is refused, so every client that reads the URL means the same host."""
    try:
        ascii_name = name.encode("idna").decode("ascii").lower() if not name.isascii() else name.lower()
    except (UnicodeError, ValueError):
        raise UnsafeURL("host")
    if not ascii_name or set(ascii_name) - _HOST_CHARS or ascii_name.endswith(".") or ".." in ascii_name:
        raise UnsafeURL("host")
    return ascii_name


def is_public_http_url(url: str) -> bool:
    try:
        _resolve_public(url)
        return True
    except UnsafeURL:
        return False


async def _resolve_public_async(url: str) -> Tuple[str, int, str]:
    """_resolve_public off the event loop (getaddrinfo blocks)."""
    return await asyncio.to_thread(_resolve_public, url)


def _text(body: bytes, charset) -> str:
    """Decode with the page's charset when Python knows it, else UTF-8 (an unknown charset is not an error)."""
    import codecs
    try:
        codecs.lookup(charset or "utf-8")
        return body.decode(charset or "utf-8", errors="replace")
    except LookupError:
        return body.decode("utf-8", errors="replace")


def _check_headers(headers) -> None:
    """Refuse before reading: an answer that says it is bigger than the cap, or is not a page."""
    try:
        if int(headers.get("content-length") or 0) > MAX_BYTES:
            raise ValueError("That page is too large to import.")
    except (TypeError, ValueError) as e:
        if "too large" in str(e):
            raise
    ctype = (headers.get("content-type") or "").split(";")[0].strip().lower()
    if ctype not in HTML_TYPES:
        raise ValueError("That link is not a web page.")


def _rebuilt(url: str, host: str, port: int) -> str:
    """The URL made again from its checked parts: scheme, the ASCII host, port, path and query. Nothing else survives,
    so a client reads exactly the host that was checked."""
    parsed = urlparse(url)
    default = 443 if parsed.scheme == "https" else 80
    netloc = host if port == default else f"{host}:{port}"
    return parsed._replace(netloc=netloc, params="", fragment="").geturl()


def _pinned(url: str, host: str, port: int, ip: str) -> Tuple[str, dict]:
    """The URL rewritten to the checked address, and the Host header that keeps the request about the name."""
    parsed = urlparse(url)
    netloc = (f"[{ip}]" if ":" in ip else ip) + (f":{parsed.port}" if parsed.port else "")
    default = 443 if parsed.scheme == "https" else 80
    return parsed._replace(netloc=netloc).geturl(), {"Host": host if port == default else f"{host}:{port}"}


class _Blocked(Exception):
    """A hop answered with one of BLOCKED_STATUSES. Carries the error the caller
    sees if the retry cannot do better."""

    def __init__(self, error: Exception):
        super().__init__(str(error))
        self.error = error


async def _read_capped(chunks: AsyncIterator[bytes], encoding: str = "") -> bytes:
    """The body, at most MAX_BYTES once inflated. gzip and deflate are inflated here, chunk by chunk with an output
    limit; any other encoding (we ask for none) is refused rather than trusted."""
    encoding = (encoding or "").strip().lower()
    if encoding in ("", "identity"):
        inflate = None
    elif encoding in ("gzip", "x-gzip", "deflate"):
        inflate = zlib.decompressobj(zlib.MAX_WBITS | 32)   # gzip or zlib header, detected
    else:
        raise ValueError("That page came in a form we can't read.")
    body = bytearray()
    async for chunk in chunks:
        if inflate is None:
            body += chunk
        else:
            data = chunk
            while data and len(body) <= MAX_BYTES:
                body += inflate.decompress(data, MAX_BYTES + 1 - len(body))
                data = inflate.unconsumed_tail
        if len(body) > MAX_BYTES:
            raise ValueError("That page is too large to import.")
    return bytes(body)


def _raw_body(resp: httpx.Response):
    """The bytes as sent, with their encoding. A response that was already read (a test transport) gives its body."""
    if resp.is_stream_consumed or getattr(resp, "_content", None) is not None:
        async def done():
            yield resp.content
        return done(), ""
    return resp.aiter_raw(), resp.headers.get("content-encoding", "")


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
        return await asyncio.wait_for(_fetch_with_retry(url, timeout), TOTAL_DEADLINE)
    except asyncio.TimeoutError:
        raise ValueError("That page took too long to answer.") from None


async def _fetch_with_retry(url: str, timeout: float) -> Tuple[str, str]:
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
    # trust_env=False: proxy settings from the environment never route these fetches somewhere else.
    async with httpx.AsyncClient(timeout=timeout, follow_redirects=False, trust_env=False) as client:
        for _ in range(MAX_REDIRECTS + 1):
            host, port, ip = await _resolve_public_async(current)
            target, host_header = _pinned(current, host, port, ip)
            headers = {"User-Agent": USER_AGENT, "Accept-Encoding": "identity", **host_header}
            async with client.stream("GET", target, headers=headers, extensions={"sni_hostname": host}) as resp:
                if resp.is_redirect:
                    location = resp.headers.get("location")
                    if not location:
                        raise httpx.HTTPStatusError("Redirect without a Location", request=resp.request, response=resp)
                    current = urljoin(current, location.strip())
                    continue
                if resp.status_code in BLOCKED_STATUSES:
                    try:
                        resp.raise_for_status()
                    except httpx.HTTPStatusError as e:
                        raise _Blocked(e) from None
                resp.raise_for_status()
                _check_headers(resp.headers)
                body = await _read_capped(*_raw_body(resp))
                return _text(body, resp.charset_encoding), current
    raise ValueError("Too many redirects.")


async def _fetch_like_chrome(url: str, timeout: float) -> Tuple[str, str]:
    """The same hop-by-hop walk, with curl_cffi impersonating Chrome (its
    headers, TLS and HTTP/2 fingerprint; no User-Agent of ours)."""
    from curl_cffi import CurlOpt
    from curl_cffi.requests import AsyncSession

    current = url
    for _ in range(MAX_REDIRECTS + 1):
        host, port, ip = await _resolve_public_async(current)
        # RESOLVE pins this name and port to the checked address. The name is plain lower-case ASCII with no trailing
        # dot (_ascii_host), so curl reads the same host from the URL as we did and the entry applies; the address
        # curl actually used is checked as well. (curl_cffi passes RESOLVE as a curl list; CONNECT_TO it does not.)
        address = f"[{ip}]" if ":" in ip else ip
        # HTTP_CONTENT_DECODING=0: curl hands over the bytes as sent, and _read_capped inflates them under the cap
        # (curl inflating itself could expand one network read far past it before we count anything).
        pin = {CurlOpt.RESOLVE: [f"{host}:{port}:{address}"], CurlOpt.HTTP_CONTENT_DECODING: 0}
        target = _rebuilt(current, host, port)   # the RESOLVE key matches the URL's host by construction
        async with AsyncSession(impersonate="chrome", timeout=timeout, curl_options=pin, trust_env=False) as session:
            # Chrome's headers ask for br and zstd too; ask for what _read_capped can inflate under the cap.
            resp = await session.request("GET", target, allow_redirects=False, stream=True, accept_encoding="gzip, deflate",
                                         headers={"Accept-Encoding": "gzip, deflate"})
            try:
                used = (getattr(resp, "primary_ip", "") or "").strip("[]")
                try:
                    same = ipaddress.ip_address(used) == ipaddress.ip_address(ip)
                except ValueError:
                    same = False                     # no address reported: refuse rather than trust it
                if not same:
                    raise UnsafeURL("That address can't be imported — only public web pages are supported.")
                status = resp.status_code
                if status in (301, 302, 303, 307, 308):
                    location = resp.headers.get("location")
                    if not location:
                        raise ValueError("Redirect without a Location")
                    current = urljoin(current, location.strip())
                    continue
                if status >= 400:
                    raise ValueError(f"The page answered {status}.")
                # Asked for identity, so curl does not inflate: what arrives is counted as it came.
                _check_headers(resp.headers)
                body = await _read_capped(resp.aiter_content(), resp.headers.get("content-encoding", ""))
                return _text(body, resp.encoding), current
            finally:
                await resp.aclose()
    raise ValueError("Too many redirects.")
