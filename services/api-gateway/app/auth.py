from fastapi import Header, HTTPException, status, Cookie, Request, Depends
from typing import Optional
from sqlalchemy.orm import Session
import os
from .pg_api_keys import validate_api_key
from .pg_auth import validate_session, hash_password
from .network_utils import get_client_ip, is_trusted_request
from .database import get_db
from .models import User

# Re-export hash_password as get_password_hash for backwards compatibility
get_password_hash = hash_password

# Authentication mode: none, api_key_only, full, or smart
AUTH_MODE = os.getenv("AUTH_MODE", "full").lower()


async def verify_api_key_only(x_api_key: Optional[str] = Header(None)):
    """
    Verify API key only (for api_key_only mode)
    """
    if not x_api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing API key. Please provide X-API-Key header.",
            headers={"WWW-Authenticate": "ApiKey"},
        )
    
    key_info = validate_api_key(x_api_key)
    
    if not key_info:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired API key",
            headers={"WWW-Authenticate": "ApiKey"},
        )
    
    return {"type": "api_key", **key_info}


async def verify_session_only(
    session_token: Optional[str] = Cookie(None, alias="session_token"),
    authorization: Optional[str] = Header(None)
):
    """
    Verify session token (supports both cookies and Authorization header)
    """
    token = None
    
    # Try Authorization header first (for mobile)
    if authorization and authorization.startswith('Bearer '):
        token = authorization.replace('Bearer ', '')
    # Fall back to cookie (for web)
    elif session_token:
        token = session_token
    
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated. Please login.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    user_info = validate_session(token)
    
    if not user_info:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session. Please login again.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    return {"type": "session", **user_info}


async def verify_api_key_or_session(
    x_api_key: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None, alias="session_token"),
    authorization: Optional[str] = Header(None)
):
    """
    Verify either a session token or an API key (supports both cookies and Authorization header).
    A valid session wins over an API key, so a signed-in person is never treated as the key; a stale session
    plus a valid key still falls through to the key.
    """
    # Try session token from Authorization header (mobile)
    if authorization and authorization.startswith('Bearer '):
        token = authorization.replace('Bearer ', '')
        user_info = validate_session(token)
        if user_info:
            return {"type": "session", **user_info}
    
    # Try session token from cookie (web)
    if session_token:
        user_info = validate_session(session_token)
        if user_info:
            return {"type": "session", **user_info}
    
    # Then an API key (for Home Assistant and other services)
    if x_api_key:
        key_info = validate_api_key(x_api_key)
        if key_info:
            return {"type": "api_key", **key_info}
    
    # Neither worked
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required. Provide either X-API-Key header or valid session.",
        headers={"WWW-Authenticate": "Bearer"},
    )


async def verify_smart_auth(
    request: Request,
    x_api_key: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None, alias="session_token"),
    authorization: Optional[str] = Header(None)
):
    """
    Smart authentication mode:
    - FIRST: Check for a session token, then an API key (explicit authentication)
    - LAST: Fall back to trusted network check (implicit authentication)
    - External network without auth → Reject
    
    This order ensures that logged-in users on trusted networks use their
    session credentials instead of being treated as anonymous trusted users.
    """
    client_ip = get_client_ip(request)
    trusted = is_trusted_request(request)
    
    # FIRST: Try session token from Authorization header (mobile)
    if authorization and authorization.startswith('Bearer '):
        token = authorization.replace('Bearer ', '')
        user_info = validate_session(token)
        if user_info:
            return {"type": "session", "trusted": trusted, **user_info}
    
    # SECOND: Try session token from cookie (web)
    if session_token:
        user_info = validate_session(session_token)
        if user_info:
            return {"type": "session", "trusted": trusted, **user_info}
    
    # THIRD: Try an API key (a valid session above wins over a key)
    if x_api_key:
        key_info = validate_api_key(x_api_key)
        if key_info:
            return {"type": "api_key", "trusted": trusted, **key_info}
    
    # LAST: Check if from trusted network (allow without explicit auth)
    if trusted:
        return {
            "type": "trusted_network",
            "name": "Local Network User",
            "client_ip": client_ip,
            "trusted": True
        }
    
    # External access with no valid auth
    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="External access requires authentication. Please login or provide an API key.",
        headers={"WWW-Authenticate": "Bearer"},
    )


async def get_current_auth(
    request: Request,
    x_api_key: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None, alias="session_token"),
    authorization: Optional[str] = Header(None)
):
    """
    Main authentication dependency - handles all AUTH_MODE options
    Use this for all protected endpoints
    Supports both cookies (web) and Authorization header (mobile)
    """
    auth = await _current_auth_for_mode(request, x_api_key, session_token, authorization)
    # A read-only API key may only read, on every route (recipes, meal plan and pictures included).
    if (auth.get("type") == "api_key" and auth.get("is_read_only")
            and request is not None and request.method not in ("GET", "HEAD", "OPTIONS")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This API key is read-only and cannot perform write operations"
        )
    return auth


async def _current_auth_for_mode(request, x_api_key, session_token, authorization):
    # Mode: none - no authentication required
    if AUTH_MODE == "none":
        return {"type": "none", "name": "Anonymous", "trusted": True}
    
    # Mode: api_key_only - require API key
    elif AUTH_MODE == "api_key_only":
        return await verify_api_key_only(x_api_key)
    
    # Mode: full - require either API key or session
    elif AUTH_MODE == "full":
        return await verify_api_key_or_session(x_api_key, session_token, authorization)
    
    # Mode: smart - network-aware authentication
    elif AUTH_MODE == "smart":
        return await verify_smart_auth(request, x_api_key, session_token, authorization)
    
    else:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Invalid AUTH_MODE: {AUTH_MODE}. Must be 'none', 'api_key_only', 'full', or 'smart'."
        )


async def require_admin(
    request: Request,
    x_api_key: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None, alias="session_token"),
    authorization: Optional[str] = Header(None)
):
    """
    Require admin user (only works in 'full' or 'smart' mode with session auth)
    Use for admin-only endpoints like user management
    """
    if AUTH_MODE not in ["full", "smart"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin features only available in 'full' or 'smart' authentication mode"
        )
    
    # Get current auth
    auth = await get_current_auth(request, x_api_key, session_token, authorization)
    
    # Trusted network users are not admin
    if auth.get("type") == "trusted_network":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access requires user login"
        )
    
    # Only session-based auth can be admin (API keys are not users)
    if auth.get("type") != "session":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access requires user login"
        )
    
    if not auth.get("is_admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required"
        )
    
    return auth


async def require_write_scope(auth=Depends(get_current_auth)):
    """
    Dependency that rejects read-only API keys on mutation endpoints.
    Session users and non-read-only API keys pass through unchanged.
    """
    if auth.get("type") == "api_key" and auth.get("is_read_only"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This API key is read-only and cannot perform write operations"
        )
    return auth


async def get_current_user(
    request: Request,
    x_api_key: Optional[str] = Header(None),
    session_token: Optional[str] = Cookie(None, alias="session_token"),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
) -> User:
    """
    Get current authenticated user as User model object
    Use this for routes that need User model (recipes, images, etc.)
    """
    # Get auth info
    auth = await get_current_auth(request, x_api_key, session_token, authorization)

    # For session auth, get User from database
    if auth.get("type") == "session":
        user_id = auth.get("id")  # Fixed: was "user_id", should be "id"
        user = db.query(User).filter(User.id == user_id).first()

        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="User not found"
            )

        return user

    # For AUTH_MODE=none or trusted network or API key, return a synthetic User
    # (This is a temporary solution until full PostgreSQL migration)
    # For now, create a mock user object for compatibility
    elif auth.get("type") in ["none", "trusted_network", "api_key"]:
        # Create a temporary User object for non-session access
        user = User(
            id="default-user-001",
            username="default_user",
            password_hash="",
            email="default@pantrypal.local",
            full_name="Default User",
            is_active=True,
            is_admin=False,
            is_demo=False
        )
        return user

    else:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required"
        )