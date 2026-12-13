"""auth routes (moved from main.py; no behaviour change)."""
import logging

from fastapi import APIRouter
from fastapi import HTTPException, Depends, Response, Request, status, Cookie, Header
from starlette.responses import RedirectResponse
from typing import Optional
import os
from pydantic import BaseModel
from ..network_utils import get_client_ip
from ..auth import get_current_auth, verify_session_only
from .. import pg_api_keys, pg_auth
from ..email_service import send_password_reset_email, send_verification_email, is_email_configured
from ..oidc import (
    oidc_public_config, verify_id_token, fetch_userinfo,
    is_oidc_enabled, get_oauth_client, extract_user_info,
    OIDC_AUTO_LINK, OIDC_AUTO_CREATE,
)
from ..gateway_common import APP_URL, AUTH_MODE, COOKIE_SECURE
from ..gateway_common import limiter

logger = logging.getLogger("app.main")  # the name these routes logged under before the split
router = APIRouter()

class CreateApiKeyRequest(BaseModel):
    name: str
    description: Optional[str] = None
    expires_in_days: Optional[int] = None
    is_read_only: bool = False

class LoginRequest(BaseModel):
    username: str
    password: str

class RegisterRequest(BaseModel):
    username: str
    password: str
    email: Optional[str] = None
    full_name: Optional[str] = None

class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str

class ForgotPasswordRequest(BaseModel):
    email: str

class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str

class VerifyEmailRequest(BaseModel):
    token: str

class ResendVerificationRequest(BaseModel):
    email: str

@router.get("/api/auth/status")
async def auth_status():
    """Get current authentication mode and configuration"""
    allow_registration = os.getenv("ALLOW_REGISTRATION", "false").lower() == "true"
    demo_mode = os.getenv("DEMO_MODE", "false").lower() == "true"

    response = {
        "auth_mode": AUTH_MODE,
        "requires_login": AUTH_MODE in ["full", "smart"],
        "requires_api_key": AUTH_MODE in ["api_key_only"],
        "allow_registration": allow_registration,
        "email_configured": is_email_configured(),
        "demo_mode": demo_mode,
        # The phone app is one binary for hosted and Core servers; these tell it which one it reached.
        # docs/api-edition.md says what api_version 1 promises.
        "server_edition": "core",
        "api_version": 1,
    }

    # Add demo accounts info if demo mode is enabled
    if demo_mode:
        demo_password = os.getenv("DEMO_ACCOUNT_PASSWORD", "demo12345")
        response["demo_accounts"] = [
            {"username": "demo1", "password": demo_password, "label": "Demo account 1"},
            {"username": "demo2", "password": demo_password, "label": "Demo account 2"},
            {"username": "demo3", "password": demo_password, "label": "Demo account 3"},
            {"username": "demo4", "password": demo_password, "label": "Demo account 4"},
        ]
        response["demo_session_minutes"] = 10

    response["oidc"] = oidc_public_config()

    return response

# ============================================================================
# AUTHENTICATION ENDPOINTS (Login/Logout/Register)
# ============================================================================

def _start_session(request: Request, response: Response, user: dict) -> dict:
    """Everything after the credentials check, shared by password and passkey sign-in (catch-up Task 14)."""
    # Check if email is verified (only if email is configured)
    if is_email_configured():
        if not pg_auth.is_email_verified(user["id"]):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Please verify your email address before logging in. Check your inbox for the verification link."
            )

    # Create session
    ip_address = request.client.host if request.client else None
    user_agent = request.headers.get("user-agent")

    # Demo accounts get 10-minute session, regular users get 7 days
    is_demo_user = user.get("is_demo", False)
    if is_demo_user:
        session_token = pg_auth.create_session(
            user_id=user["id"],
            ip_address=ip_address,
            user_agent=user_agent,
            expires_in_minutes=10  # Demo accounts auto-logout after 10 minutes
        )
        max_age = 10 * 60  # 10 minutes
    else:
        session_token = pg_auth.create_session(
            user_id=user["id"],
            ip_address=ip_address,
            user_agent=user_agent,
            expires_in_days=7
        )
        max_age = 7 * 24 * 60 * 60  # 7 days

    # Set session cookie
    response.set_cookie(
        key="session_token",
        value=session_token,
        httponly=True,
        max_age=max_age,
        samesite="lax",
        secure=COOKIE_SECURE
    )

    logger.info("AUDIT login user_id=%s username=%s ip=%s", user["id"], user["username"], ip_address)

    response_data = {
        "message": "Login successful",
        "user": user,
        "session_token": session_token  # Also return in body for mobile apps
    }

    # Add demo warning if applicable
    if is_demo_user:
        response_data["demo_warning"] = "Demo account - you will be automatically logged out after 10 minutes"

    return response_data


@router.post("/api/auth/login")
@limiter.limit("10/minute")
async def login(request: Request, body: LoginRequest, response: Response):
    """Login with username and password (works in 'full' or 'smart' mode)"""
    if AUTH_MODE not in ["full", "smart"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Login not available in '{AUTH_MODE}' mode. Set AUTH_MODE=full or smart to enable."
        )

    user = pg_auth.authenticate_user(body.username, body.password)

    if not user:
        ip_address = request.client.host if request.client else "unknown"
        logger.warning("AUDIT failed_login username=%s ip=%s", body.username, ip_address)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password"
        )

    return _start_session(request, response, user)

@router.post("/api/auth/logout")
async def logout(
    response: Response,
    session_token: Optional[str] = Cookie(None, alias="session_token"),
    authorization: Optional[str] = Header(None),
):
    """Logout: end the current session on the server and clear the cookie, in every AUTH_MODE"""
    token = None
    if authorization and authorization.startswith('Bearer '):
        token = authorization.replace('Bearer ', '')
    elif session_token:
        token = session_token
    if token:
        pg_auth.delete_session(token)
    response.delete_cookie(key="session_token")
    return {"message": "Logged out successfully" if token else "Not logged in via session"}

@router.post("/api/auth/register")
@limiter.limit("5/minute")
async def register(request: Request, body: RegisterRequest, response: Response):
    """Register a new user (only works in 'full' or 'smart' mode)"""
    if AUTH_MODE not in ["full", "smart"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Registration not available in '{AUTH_MODE}' mode. Set AUTH_MODE=full or smart to enable."
        )

    # Check if registration is allowed
    allow_registration = os.getenv("ALLOW_REGISTRATION", "false").lower() == "true"
    if not allow_registration:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Registration is currently disabled. Contact your administrator."
        )

    # Require email for registration
    if not body.email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email is required for registration"
        )

    try:
        user = pg_auth.create_user(
            username=body.username,
            password=body.password,
            email=body.email,
            full_name=body.full_name,
            is_admin=False
        )

        # Send verification email if email is configured
        if is_email_configured():
            try:
                # Use APP_URL if configured, otherwise fall back to request URL
                base_url = APP_URL or (request.url.scheme + "://" + request.url.netloc)
                verification_token = pg_auth.create_email_verification_token(user["id"])
                send_verification_email(body.email, body.username, verification_token, base_url)

                return {
                    "message": "Registration successful! Please check your email to verify your account.",
                    "email_sent": True,
                    "user": {
                        "id": user["id"],
                        "username": user["username"],
                        "email": user["email"]
                    }
                }
            except Exception as e:
                print(f"Failed to send verification email: {e}")
                # If email fails, still create account but inform user
                return {
                    "message": "Registration successful, but we couldn't send the verification email. Please contact your administrator.",
                    "email_sent": False,
                    "user": {
                        "id": user["id"],
                        "username": user["username"],
                        "email": user["email"]
                    }
                }
        else:
            # Email is not configured: sign in straight away, but the address stays unverified (nobody has
            # confirmed it), so a single sign-on login is never joined to this account by email.

            # Auto-login after registration
            ip_address = request.client.host if request.client else None
            user_agent = request.headers.get("user-agent")

            session_token = pg_auth.create_session(
                user_id=user["id"],
                ip_address=ip_address,
                user_agent=user_agent,
                expires_in_days=7
            )

            response.set_cookie(
                key="session_token",
                value=session_token,
                httponly=True,
                max_age=7 * 24 * 60 * 60,
                samesite="lax",
                secure=COOKIE_SECURE
            )

            return {
                "message": "Registration successful (email verification disabled)",
                "user": user,
                "session_token": session_token
            }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/api/auth/me")
async def get_current_user(auth = Depends(get_current_auth)):
    """Get current authenticated user info"""
    return auth

@router.post("/api/auth/onboarding-done")
async def mark_onboarding_done(auth = Depends(get_current_auth)):
    """Mark onboarding as complete for the current session user"""
    if auth.get("type") == "session":
        pg_auth.mark_onboarding_done(auth["id"])
    return {"message": "ok"}

@router.post("/api/auth/change-password")
async def change_password(request: ChangePasswordRequest, auth = Depends(get_current_auth)):
    """Change password for current user"""
    if AUTH_MODE not in ["full", "smart"]:
        raise HTTPException(status_code=400, detail="Password change only available in 'full' or 'smart' mode")
    
    if auth.get("type") != "session":
        raise HTTPException(status_code=400, detail="Password change only available for logged-in users")
    
    # Verify current password
    user = pg_auth.authenticate_user(auth["username"], request.current_password)
    if not user:
        logger.warning("AUDIT failed_password_change user_id=%s username=%s", auth["id"], auth["username"])
        raise HTTPException(status_code=401, detail="Current password is incorrect")

    # Update password
    try:
        success = pg_auth.update_user_password(auth["id"], request.new_password)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    if success:
        logger.info("AUDIT password_changed user_id=%s username=%s", auth["id"], auth["username"])
        return {"message": "Password changed successfully"}
    else:
        raise HTTPException(status_code=500, detail="Failed to change password")

@router.post("/api/auth/forgot-password")
@limiter.limit("5/minute")
async def forgot_password(request: Request, body: ForgotPasswordRequest):
    """Request password reset email"""
    if AUTH_MODE not in ["full", "smart"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset not available in current auth mode"
        )

    if not is_email_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Email service not configured. Contact your administrator."
        )

    # Look up user first to get username (don't reveal if email exists)
    user = pg_auth.find_user_by_email(body.email)
    token = pg_auth.create_password_reset_token(body.email) if user else None

    if token:
        try:
            # Use APP_URL if configured, otherwise fall back to request URL
            base_url = APP_URL or (request.url.scheme + "://" + request.url.netloc)
            send_password_reset_email(body.email, token, base_url, username=user["username"])
        except Exception as e:
            print(f"Failed to send reset email: {e}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to send reset email. Please try again later."
            )
    
    # Always return success (don't reveal if email exists)
    return {
        "message": "If that email is registered, you'll receive a password reset link shortly."
    }

@router.post("/api/auth/reset-password")
async def reset_password(request: ResetPasswordRequest):
    """Reset password using token from email"""
    if AUTH_MODE not in ["full", "smart"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset not available in current auth mode"
        )
    
    success = pg_auth.use_reset_token(request.token, request.new_password)

    if not success:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset token"
        )

    return {"message": "Password reset successful. You can now login with your new password."}

@router.post("/api/auth/verify-email")
async def verify_email(request: VerifyEmailRequest):
    """Verify email address using token from email"""
    if AUTH_MODE not in ["full", "smart"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email verification not available in current auth mode"
        )

    success = pg_auth.verify_email_token(request.token)

    if not success:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification token"
        )

    return {"message": "Email verified successfully! You can now login to your account."}

@router.post("/api/auth/resend-verification")
@limiter.limit("3/minute")
async def resend_verification(request: Request, body: ResendVerificationRequest):
    """Resend verification email"""
    if AUTH_MODE not in ["full", "smart"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email verification not available in current auth mode"
        )

    if not is_email_configured():
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Email service is not configured"
        )

    # Find user by email using pg_auth helper
    user = pg_auth.find_user_by_email(body.email)

    if not user:
        # Don't reveal if email exists
        return {"message": "If that email is registered and unverified, you'll receive a verification link shortly."}

    if user['email_verified']:
        return {"message": "This email is already verified. You can login to your account."}

    # Create new verification token
    try:
        # Use APP_URL if configured, otherwise fall back to request URL
        base_url = APP_URL or (request.url.scheme + "://" + request.url.netloc)
        verification_token = pg_auth.create_email_verification_token(user['id'])
        send_verification_email(body.email, user['username'], verification_token, base_url)

        return {"message": "If that email is registered and unverified, you'll receive a verification link shortly."}
    except Exception as e:
        print(f"Failed to send verification email: {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to send verification email. Please try again later."
        )

# ============================================================================
# OIDC AUTHENTICATION (native token verification — Google, Apple)
# ============================================================================

class OidcAuthRequest(BaseModel):
    provider: str  # "google" | "apple"
    id_token: Optional[str] = None       # preferred — a signed JWT from the provider
    access_token: Optional[str] = None   # fallback — Google's native flow commonly yields this instead
    full_name: Optional[str] = None      # Apple only returns this on first sign-in


SSO_REFUSED_DETAIL = "Could not sign you in with this provider. Ask your admin."


def _refuse_sso_sign_in(provider: str, existing_user: Optional[dict] = None):
    """Refuse an SSO sign-in with one message for every reason, so the answer never says whether an account
    exists. When an account already holds the address but cannot be joined automatically (one side has not
    verified it), log it so an admin can resolve it."""
    if existing_user:
        logger.warning(
            "SSO sign-in with %s refused: account %s already uses the address the provider gave, and it cannot "
            "be joined automatically (the address is not verified on both sides, or the account is disabled). To "
            "resolve it, the "
            "account's owner confirms the address from a confirmation email, or an admin changes that account's "
            "email or deletes the account.",
            provider, existing_user.get("id"),
        )
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=SSO_REFUSED_DETAIL)


@router.post("/api/auth/oidc")
@limiter.limit("10/minute")
async def oidc_login(request: Request, body: OidcAuthRequest, response: Response):
    """
    Sign in or register using a token obtained natively on-device
    (expo-auth-session for Google, expo-apple-authentication for Apple).
    The client never talks to this server during the provider handshake —
    it hands us the already-issued token, and we verify/exchange it here.
    """
    try:
        if body.id_token:
            claims = await verify_id_token(body.provider, body.id_token)
        elif body.access_token:
            claims = await fetch_userinfo(body.provider, body.access_token)
        else:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Provide id_token or access_token")
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(e))

    provider_user_id = claims.get("sub")
    email = claims.get("email")
    email_verified = claims.get("email_verified", False)
    if not provider_user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="ID token did not include a subject claim")

    connection = pg_auth.find_oidc_connection(body.provider, provider_user_id)

    if connection:
        if not connection["is_active"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User account is disabled")
        user_id = connection["user_id"]
        pg_auth.update_oidc_last_login(body.provider, provider_user_id)
    else:
        # Only link to an existing account if the provider has verified the
        # email — prevents account takeover via an unverified email claim.
        existing_user = pg_auth.find_user_by_email(email) if email else None
        if not pg_auth.can_auto_link(existing_user, email_verified):
            existing_user = None
        if existing_user:
            user_id = existing_user["id"]
            pg_auth.create_oidc_connection(user_id, body.provider, provider_user_id, email)
        elif email and pg_auth.find_user_by_email(email):
            _refuse_sso_sign_in(body.provider, pg_auth.find_user_by_email(email))
        elif os.getenv("ALLOW_REGISTRATION", "false").lower() != "true":
            _refuse_sso_sign_in(body.provider)
        else:
            username = email.split("@")[0] if email else f"{body.provider}_{provider_user_id[:8]}"
            new_user = pg_auth.create_user_from_oidc(
                username=username,
                email=email,
                full_name=body.full_name or claims.get("name"),
                email_verified=pg_auth.claim_is_true(email_verified),
            )
            user_id = new_user["id"]
            pg_auth.create_oidc_connection(user_id, body.provider, provider_user_id, email)

    session_token = pg_auth.create_session(
        user_id=user_id,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent"),
        expires_in_days=7,
    )

    response.set_cookie(
        key="session_token",
        value=session_token,
        httponly=True,
        max_age=7 * 24 * 60 * 60,
        samesite="lax",
        secure=COOKIE_SECURE
    )

    return {
        "message": "Login successful",
        "user": pg_auth.get_user_by_id(user_id),
        "session_token": session_token,
    }


# ============================================================================
# GENERIC OIDC (redirect flow — self-hosted IdPs: Authentik, Keycloak, etc.)
# ============================================================================

@router.get("/api/auth/oidc/login")
async def oidc_redirect_login(request: Request, mobile_state: Optional[str] = None):
    """Start the authorization-code redirect flow against the configured IdP."""
    if not is_oidc_enabled():
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="OIDC authentication is not enabled")

    # Stash mobile_state in the session so it can be echoed back after the
    # provider redirects to our callback.
    if mobile_state:
        request.session['mobile_state'] = mobile_state

    redirect_uri = request.url_for('oidc_redirect_callback')
    client = get_oauth_client()
    return await client.authorize_redirect(request, redirect_uri)


@router.get("/api/auth/oidc/callback")
async def oidc_redirect_callback(request: Request, response: Response):
    """Handle the IdP's redirect back after the user authenticates."""
    if not is_oidc_enabled():
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="OIDC authentication is not enabled")

    try:
        client = get_oauth_client()
        token = await client.authorize_access_token(request)

        userinfo = token.get('userinfo')
        if not userinfo:
            userinfo = await client.userinfo(token=token)

        oidc_user = extract_user_info(userinfo)
    except Exception as e:
        logger.error("OIDC callback error: %s", e)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="OIDC authentication failed")

    provider_user_id = oidc_user['oidc_id']
    if not provider_user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Provider did not return a subject claim")

    connection = pg_auth.find_oidc_connection('oidc', provider_user_id)

    if connection:
        if not connection['is_active']:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User account is disabled")
        user_id = connection['user_id']
        pg_auth.update_oidc_last_login('oidc', provider_user_id)
    else:
        # Only auto-link to an existing account if the IdP has verified the
        # email — prevents account takeover via an unverified email claim.
        existing_user = None
        if OIDC_AUTO_LINK and oidc_user['email']:
            existing_user = pg_auth.find_user_by_email(oidc_user['email'])
            if not pg_auth.can_auto_link(existing_user, oidc_user['email_verified']):
                existing_user = None

        if existing_user:
            user_id = existing_user['id']
            pg_auth.create_oidc_connection(user_id, 'oidc', provider_user_id, oidc_user['email'])
        elif oidc_user['email'] and pg_auth.find_user_by_email(oidc_user['email']):
            _refuse_sso_sign_in('oidc', pg_auth.find_user_by_email(oidc_user['email']))
        elif OIDC_AUTO_CREATE:
            new_user = pg_auth.create_user_from_oidc(
                username=oidc_user['username'],
                email=oidc_user['email'],
                full_name=oidc_user['name'],
                email_verified=oidc_user['email_verified'],
            )
            user_id = new_user['id']
            pg_auth.create_oidc_connection(user_id, 'oidc', provider_user_id, oidc_user['email'])
        else:
            _refuse_sso_sign_in('oidc')

    session_token = pg_auth.create_session(
        user_id=user_id,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )

    mobile_state = request.session.pop('mobile_state', None)

    response.set_cookie(
        key="session_token",
        value=session_token,
        httponly=True,
        max_age=30 * 24 * 60 * 60,
        samesite="lax",
        secure=COOKIE_SECURE
    )

    if mobile_state:
        import urllib.parse
        params = urllib.parse.urlencode({"token": session_token, "state": mobile_state})
        return RedirectResponse(url=f"pantrypal://auth?{params}")

    return {"status": "success", "message": "Successfully logged in via OIDC"}


# ============================================================================
# API KEY MANAGEMENT ENDPOINTS
# ============================================================================

def _may_manage_key(key: Optional[dict], auth: dict) -> bool:
    """Your own keys, or any key for an admin (including keys made before owners were recorded)."""
    if not key:
        return False
    return bool(auth.get("is_admin")) or (key.get("user_id") is not None and key.get("user_id") == auth.get("id"))


# Key management always needs a signed-in person (a session), whatever AUTH_MODE is: an API key cannot make,
# list or revoke keys, so a read-only key can never mint a write key.
@router.post("/api/auth/keys")
async def create_api_key(request: CreateApiKeyRequest, auth = Depends(verify_session_only)):
    """Create a new API key owned by the signed-in account"""
    # Demo accounts cannot create API keys
    if auth.get("is_demo", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo accounts cannot create API keys. Please create a regular account to use API keys."
        )

    try:
        key_info = pg_api_keys.create_api_key(
            name=request.name,
            description=request.description,
            expires_in_days=request.expires_in_days,
            is_read_only=request.is_read_only,
            user_id=auth["id"],
        )
        return {
            "message": "Save this key now. It won't be shown again.",
            "api_key": key_info["key"],
            "key_info": {
                "id": key_info["id"],
                "name": key_info["name"],
                "description": key_info["description"],
                "created_at": key_info["created_at"],
                "expires_at": key_info["expires_at"],
                "is_read_only": key_info["is_read_only"],
            }
        }
    except Exception as e:
        logger.error("Failed to create API key: %s", e)
        raise HTTPException(status_code=500, detail="Failed to create API key")

@router.get("/api/auth/keys")
async def list_api_keys(auth = Depends(verify_session_only)):
    """List your own API keys, or every key for an admin (never the key values)"""
    try:
        keys = pg_api_keys.list_api_keys(None if auth.get("is_admin") else auth["id"])
        return {"keys": keys, "total": len(keys)}
    except Exception as e:
        logger.error("Failed to list API keys: %s", e)
        raise HTTPException(status_code=500, detail="Failed to list API keys")

@router.delete("/api/auth/keys/{key_id}")
async def delete_api_key(key_id: str, auth = Depends(verify_session_only)):
    """Permanently delete one of your API keys (any key for an admin)"""
    if not _may_manage_key(pg_api_keys.get_api_key(key_id), auth):
        raise HTTPException(status_code=404, detail="API key not found")
    try:
        success = pg_api_keys.delete_api_key(key_id)
        if not success:
            raise HTTPException(status_code=404, detail="API key not found")
        return {"message": "API key deleted successfully", "key_id": key_id}
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Failed to delete API key %s: %s", key_id, e)
        raise HTTPException(status_code=500, detail="Failed to delete API key")

@router.post("/api/auth/keys/{key_id}/revoke")
async def revoke_api_key(key_id: str, auth = Depends(verify_session_only)):
    """Revoke (deactivate) one of your API keys (any key for an admin) without deleting it"""
    if not _may_manage_key(pg_api_keys.get_api_key(key_id), auth):
        raise HTTPException(status_code=404, detail="API key not found")
    try:
        success = pg_api_keys.revoke_api_key(key_id)
        if not success:
            raise HTTPException(status_code=404, detail="API key not found")
        return {"message": "API key revoked successfully", "key_id": key_id}
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Failed to revoke API key %s: %s", key_id, e)
        raise HTTPException(status_code=500, detail="Failed to revoke API key")
