"""Settings and helpers the gateway routes share (moved from main.py)."""
import os

from slowapi import Limiter

from .network_utils import get_client_ip

limiter = Limiter(key_func=get_client_ip)

# Get AUTH_MODE for informational purposes
AUTH_MODE = os.getenv("AUTH_MODE", "full").lower()

INVENTORY_SERVICE_URL = os.getenv("INVENTORY_SERVICE_URL", "http://inventory-service:8001")
LOOKUP_SERVICE_URL = os.getenv("LOOKUP_SERVICE_URL", "http://lookup-service:8002")

_INTERNAL_TOKEN = os.getenv("INTERNAL_SERVICE_TOKEN", "")
_INTERNAL_HEADERS = {"X-Internal-Token": _INTERNAL_TOKEN} if _INTERNAL_TOKEN else {}

COOKIE_SECURE = os.getenv("COOKIE_SECURE", "false").lower() == "true"

# Base URL for email links (password reset, email verification)
# If not set, will fall back to using the incoming request URL
APP_URL = os.getenv("APP_URL")
