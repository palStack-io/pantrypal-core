"""Smart mode trusts the address that connected to pantryPal, never one the client wrote into a header.

The bundled nginx appends the address it saw to X-Forwarded-For, so only the right-most entry counts, and only when
the request came from nginx (an internal peer). A request that already carried proxy headers when it reached nginx
came through another proxy, or wrote them itself, and is never treated as on the home network.
"""
import asyncio

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app import auth, network_utils

NGINX = "172.18.0.5"  # nginx on the compose network


def _request(peer, headers=None):
    raw = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    return Request({"type": "http", "method": "GET", "path": "/", "headers": raw, "client": (peer, 40000)})


@pytest.fixture(autouse=True)
def home_network(monkeypatch):
    monkeypatch.setenv("TRUSTED_NETWORKS", "192.168.1.0/24")


def test_right_most_entry_from_nginx_is_the_client():
    req = _request(NGINX, {"X-Forwarded-For": "192.168.1.20"})
    assert network_utils.get_client_ip(req) == "192.168.1.20"
    assert network_utils.is_trusted_request(req) is True


def test_forged_left_entry_is_ignored():
    # The visitor sent "192.168.1.20"; nginx appended the real address.
    req = _request(NGINX, {"X-Forwarded-For": "192.168.1.20, 8.8.8.8"})
    assert network_utils.get_client_ip(req) == "8.8.8.8"
    assert network_utils.is_trusted_request(req) is False


def test_any_header_from_before_nginx_means_not_home():
    # Even a home address on the right: there was another hop, so nginx did not see the visitor itself.
    req = _request(NGINX, {"X-Forwarded-For": "8.8.8.8, 192.168.1.20"})
    assert network_utils.is_trusted_request(req) is False
    assert network_utils.is_trusted_request(_request(NGINX, {
        "X-Forwarded-For": "192.168.1.20", "Forwarded": "for=192.168.1.20"})) is False


def test_headers_from_a_public_peer_are_ignored():
    req = _request("8.8.8.8", {"X-Forwarded-For": "192.168.1.20", "X-Real-IP": "192.168.1.20"})
    assert network_utils.get_client_ip(req) == "8.8.8.8"
    assert network_utils.is_trusted_request(req) is False


def test_x_real_ip_alone_is_not_trusted():
    req = _request(NGINX, {"X-Real-IP": "192.168.1.20"})
    assert network_utils.get_client_ip(req) == NGINX
    assert network_utils.is_trusted_request(req) is False


def test_empty_trusted_networks_means_the_defaults(monkeypatch):
    monkeypatch.setenv("TRUSTED_NETWORKS", "")
    assert network_utils.is_trusted_network("192.168.4.4") is True
    assert network_utils.is_trusted_network("8.8.8.8") is False


def _smart(req):
    return asyncio.run(auth.verify_smart_auth(req, None, None, None))


def test_smart_mode_lets_a_home_visitor_in():
    assert _smart(_request(NGINX, {"X-Forwarded-For": "192.168.1.20"}))["type"] == "trusted_network"


@pytest.mark.parametrize("headers", [
    {"X-Forwarded-For": "192.168.1.20, 8.8.8.8"},
    {"X-Forwarded-For": "192.168.1.20, 192.168.1.20"},
    {"X-Real-IP": "192.168.1.20"},
    {"Forwarded": "for=192.168.1.20"},
    {"X-Forwarded-For": "192.168.1.20", "X-Upstream-Real-IP": "8.8.8.8"},
    {"X-Forwarded-For": "192.168.1.20", "CF-Connecting-IP": "8.8.8.8"},
    {"X-Forwarded-For": "192.168.1.20", "True-Client-IP": "8.8.8.8"},
    {"X-Forwarded-For": "192.168.1.20", "Via": "1.1 caddy"},
    {"X-Forwarded-For": "192.168.1.20", "X-Forwarded-Host": "pantry.example.com"},
])
def test_smart_mode_refuses_a_forged_home_address(headers):
    with pytest.raises(HTTPException) as e:
        _smart(_request(NGINX, headers))
    assert e.value.status_code == 401
