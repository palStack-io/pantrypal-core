"""
Startup checks on configuration.

The Portainer stack file ships with CHANGEME_* placeholders for every secret.
If one of them is deployed as-is, the server would run with a value anyone can
read in the repository, so the gateway refuses to start instead.
"""
import os
from typing import Mapping, Optional
from urllib.parse import urlsplit

SECRET_VARS = (
    "SECRET_KEY",
    "ENCRYPTION_SALT",
    "INTERNAL_SERVICE_TOKEN",
    "ADMIN_DEFAULT_PASSWORD",
)

PLACEHOLDER_PREFIXES = ("changeme", "change_me", "change-me")


def _is_placeholder(value: Optional[str]) -> bool:
    return bool(value) and value.strip().lower().startswith(PLACEHOLDER_PREFIXES)


def placeholder_secrets(env: Mapping[str, str]) -> list:
    """Names of the secrets that still hold a CHANGEME placeholder."""
    found = [name for name in SECRET_VARS if _is_placeholder(env.get(name))]
    database_url = env.get("DATABASE_URL")
    if database_url:
        try:
            db_password = urlsplit(database_url).password
        except ValueError:
            db_password = None
        if _is_placeholder(db_password):
            found.append("DATABASE_URL (database password)")
    return found


def refuse_placeholder_secrets(env: Mapping[str, str] = os.environ) -> None:
    """Stop the process if any secret is still a CHANGEME placeholder."""
    found = placeholder_secrets(env)
    if found:
        raise SystemExit(
            "Refusing to start: these settings still hold a CHANGEME placeholder: "
            + ", ".join(found)
            + ". Generate your own values (for example `openssl rand -hex 32`) and start again."
        )

