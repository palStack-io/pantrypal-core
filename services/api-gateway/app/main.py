from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.middleware.sessions import SessionMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
import logging
import os

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)
from .config_guard import cors_settings, refuse_placeholder_secrets

# Stop before serving anything if a secret is still a CHANGEME placeholder.
refuse_placeholder_secrets()

# Import auth modules

# Import database and services
from .database import init_db
from .local_storage_service import get_local_storage_service

# Import routers
from .routes import images, meal_plan, recipes
from .routes import auth as auth_routes
from .routes import checkin, homeassistant, inventory, items, misc, notifications, passkeys, shopping, shopping_stores, user_admin, users, tips
from .gateway_common import AUTH_MODE, limiter  # noqa: F401  (re-exported for tests and scripts)

app = FastAPI(title="PantryPal API Gateway", version="2.0.0")

# Rate limiter — keyed by client IP (defined in gateway_common so the route modules share it)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['X-Frame-Options'] = 'DENY'
        response.headers['X-XSS-Protection'] = '1; mode=block'
        response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
        response.headers['Permissions-Policy'] = 'camera=(), microphone=(), geolocation=()'
        return response

app.add_middleware(SecurityHeadersMiddleware)
# Only needed to carry OAuth state/nonce (and mobile_state) across the
# generic OIDC redirect round-trip — the native Google/Apple flow and
# regular session-token auth don't touch this.
app.add_middleware(
    SessionMiddleware,
    secret_key=os.getenv("SECRET_KEY", os.getenv("ENCRYPTION_SALT", "change-me-in-production")),
    https_only=False,
    same_site="lax",
)

# Startup event: Initialize database and local storage
@app.on_event("startup")
async def startup_event():
    """Initialize database tables and local storage directories"""
    print("🚀 Starting PantryPal API Gateway...")

    # Initialize PostgreSQL database
    try:
        init_db()
        print("✓ Database tables initialized")
    except Exception as e:
        print(f"⚠️  Database initialization warning: {e}")

    # Initialize local storage directories
    try:
        get_local_storage_service()
        print("✓ Local storage initialized")
    except Exception as e:
        print(f"⚠️  Local storage initialization warning: {e}")

    print("✓ PantryPal API Gateway ready")

# Include routers
app.include_router(images.router)
app.include_router(recipes.router)
app.include_router(meal_plan.router)
# The routes that used to live in this file, in their old order (FastAPI matches in registration order).
for _module in (misc, auth_routes, passkeys, users, items, shopping, shopping_stores, homeassistant, notifications, user_admin, inventory, checkin, tips):
    app.include_router(_module.router)

# CORS: the web app is served from the same origin as the API and needs none.
# CORS_ORIGINS="*" allows any origin without credentials; a comma-separated list
# allows those origins; unset allows only APP_URL's origin (or none).
cors_origins, allow_credentials = cors_settings(os.getenv("CORS_ORIGINS"), os.getenv("APP_URL"))

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=allow_credentials,
    allow_methods=["*"],
    allow_headers=["*"],
)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
