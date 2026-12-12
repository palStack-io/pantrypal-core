import ipaddress
import os
from typing import List


def get_trusted_networks() -> List[ipaddress.IPv4Network]:
    """
    Parse TRUSTED_NETWORKS environment variable into list of IPv4Network objects
    Default: Common private network ranges
    """
    default_networks = [
        "192.168.0.0/16",    # Common home networks
        "10.0.0.0/8",        # Private network
        "172.16.0.0/12",     # Private network
        "127.0.0.0/8",       # Localhost
    ]
    
    # An empty value (compose passes TRUSTED_NETWORKS= when it is unset) means the defaults.
    networks_str = os.getenv("TRUSTED_NETWORKS") or ",".join(default_networks)
    networks = []
    
    for network_str in networks_str.split(","):
        network_str = network_str.strip()
        if network_str:
            try:
                networks.append(ipaddress.IPv4Network(network_str, strict=False))
            except Exception as e:
                print(f"Warning: Invalid network '{network_str}': {e}")
    
    return networks


def is_trusted_network(client_ip: str) -> bool:
    """
    Check if client IP is in a trusted network
    """
    if not client_ip:
        return False
    
    try:
        # Parse client IP
        ip = ipaddress.IPv4Address(client_ip)
        
        # Check against trusted networks
        trusted_networks = get_trusted_networks()
        
        for network in trusted_networks:
            if ip in network:
                return True
        
        return False
    except Exception as e:
        print(f"Error checking trusted network for {client_ip}: {e}")
        return False


def _parse_ip(value: str):
    try:
        return ipaddress.ip_address((value or "").strip())
    except ValueError:
        return None


def _peer_is_internal(request) -> bool:
    """True when the direct peer is on a private or loopback address, i.e. our own nginx on the compose network."""
    peer = _parse_ip(request.client.host) if request.client else None
    return bool(peer and (peer.is_private or peer.is_loopback))


def _forwarded_chain(request) -> List[str]:
    header = request.headers.get("X-Forwarded-For") or ""
    return [part.strip() for part in header.split(",") if part.strip()]


def get_client_ip(request) -> str:
    """
    The address of whoever connected to pantryPal.

    The bundled nginx appends the address it saw to X-Forwarded-For, so the RIGHT-most entry is the one nginx wrote.
    Entries to its left were sent by the client or by another proxy and are never trusted. The header is read only
    when the direct peer is internal (nginx on the compose network); otherwise the direct peer address is used.
    """
    peer = request.client.host if request.client else ""
    if _peer_is_internal(request):
        chain = _forwarded_chain(request)
        if chain and _parse_ip(chain[-1]):
            return chain[-1]
    return peer or "unknown"


# Headers a reverse proxy, tunnel or CDN adds and our nginx passes through untouched. Our nginx overwrites
# X-Real-IP, so it copies any incoming value to X-Upstream-Real-IP first.
_OTHER_PROXY_HEADERS = (
    "Forwarded", "X-Upstream-Real-IP", "CF-Connecting-IP", "True-Client-IP", "X-Client-IP",
    "X-Forwarded-Host", "X-Forwarded-Server", "Via",
)


def came_through_another_proxy(request) -> bool:
    """
    True when the request reached our nginx with proxy headers already on it: another reverse proxy or tunnel sits in
    front (Caddy, Traefik, cloudflared...), or the client wrote the headers itself. Either way the address nginx saw
    is not the visitor's own, so it must not count as being on the home network.
    """
    if any(request.headers.get(h) for h in _OTHER_PROXY_HEADERS):
        return True
    if _peer_is_internal(request):
        return len(_forwarded_chain(request)) > 1
    return bool(_forwarded_chain(request))


def is_trusted_request(request) -> bool:
    """Smart mode: the visitor connected straight to pantryPal from an address in TRUSTED_NETWORKS."""
    if came_through_another_proxy(request):
        return False
    return is_trusted_network(get_client_ip(request))
