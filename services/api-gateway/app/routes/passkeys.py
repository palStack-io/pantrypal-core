"""Passkeys: sign in with Touch ID, Face ID, a phone or a security key (catch-up Task 14; ported from
pantrypal_premium 6d1214c). Off until WEBAUTHN_RP_ID is set (app/passkey_store.py).

Sign-in: POST /api/auth/passkey/options and /verify (the same session, cookie and checks as POST /api/auth/login).
Managing: GET /api/passkeys, POST /api/passkeys/register/options (your password; Google or Apple accounts, whose
password is random: a sign-in in the last 10 minutes), POST /api/passkeys/register/verify, PUT and DELETE
/api/passkeys/{id}."""
import logging
import os
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from .. import passkey_store as store
from .. import pg_auth
from ..auth import get_current_auth

from ..gateway_common import APP_URL, AUTH_MODE, limiter

logger = logging.getLogger(__name__)
router = APIRouter(tags=["passkeys"])
DEMO_MODE = os.getenv("DEMO_MODE", "false").lower() == "true"
FRESH_SIGNIN_MINUTES = 10


class VerifyBody(BaseModel):
    challenge_id: Optional[str] = None
    credential: Optional[dict] = None


class RegisterOptionsBody(BaseModel):
    password: Optional[str] = None


class RegisterVerifyBody(VerifyBody):
    name: Optional[str] = None


class RenameBody(BaseModel):
    name: Optional[str] = None


def _session_user(auth: dict) -> dict:
    if auth.get("type") != "session" or not auth.get("id"):
        # 403, not 401: an API key or a trusted-network visit is signed in, just not as one person with a session,
        # and the web app treats a 401 as "your session ended" and signs the person out.
        raise HTTPException(status_code=403, detail="Sign in with your account to manage passkeys")
    return auth


def _session_token(request: Request) -> Optional[str]:
    """The token the way get_current_auth reads it (app/auth.py: a case-sensitive "Bearer " header first, then the
    cookie), so the recent-sign-in check looks at the session that signed this request in."""
    header = request.headers.get("authorization") or ""
    if header.startswith("Bearer "):
        return header.replace("Bearer ", "")
    return request.cookies.get("session_token")


@router.get("/api/auth/passkey/status")
async def passkey_status():
    """Whether this server offers passkeys, so the sign-in page and Settings can say so instead of failing."""
    return {"enabled": store.enabled() and AUTH_MODE in ["full", "smart"]}


@router.post("/api/auth/passkey/options")
@limiter.limit("20/minute")
async def passkey_options(request: Request):
    if AUTH_MODE not in ["full", "smart"]:
        raise HTTPException(status_code=400, detail="Sign-in is not available in this mode")
    try:
        return store.signin_options()
    except store.PasskeyError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/api/auth/passkey/verify")
@limiter.limit("10/minute")
async def passkey_verify(request: Request, body: VerifyBody, response: Response):
    from .auth import _start_session
    if AUTH_MODE not in ["full", "smart"]:
        raise HTTPException(status_code=400, detail="Sign-in is not available in this mode")
    ip_address = request.client.host if request.client else None
    try:
        user_id = store.signin_verify(body.challenge_id, body.credential)
    except store.PasskeyError as exc:
        logger.warning("AUDIT failed_login method=passkey reason=%s ip=%s", exc, ip_address)
        raise HTTPException(status_code=401, detail=str(exc))
    user = pg_auth.login_payload_for(user_id)
    if not user:
        logger.warning("AUDIT failed_login method=passkey user_id=%s reason=inactive_or_missing ip=%s", user_id, ip_address)
        raise HTTPException(status_code=401, detail=store.kit.SIGNIN_FAILED)
    return _start_session(request, response, user)


@router.get("/api/passkeys")
async def list_passkeys(auth=Depends(get_current_auth)):
    user = _session_user(auth)
    return {"passkeys": store.list_for(user["id"]), "needs": store.needs(user["id"])}


@router.post("/api/passkeys/register/options")
@limiter.limit("10/minute")
async def register_options(request: Request, body: RegisterOptionsBody, auth=Depends(get_current_auth)):
    user = _session_user(auth)
    if DEMO_MODE or auth.get("is_demo"):
        raise HTTPException(status_code=403, detail="Passkeys can't be added on the demo.")
    if store.needs(user["id"]) == "password":
        if not body.password or not pg_auth.authenticate_user(user["username"], body.password):
            raise HTTPException(status_code=403, detail={"code": "reauth_failed",
                                                         "message": "That password is not right. Try again."})
    else:
        age = store.session_age_minutes(_session_token(request), user["id"])
        if age is None or age > FRESH_SIGNIN_MINUTES:
            raise HTTPException(status_code=403, detail={"code": "reauth_required",
                                                         "message": "Sign out and sign in again, then add the passkey."})
    try:
        return store.register_options(user["id"])
    except store.PasskeyError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/api/passkeys/register/verify", status_code=201)
@limiter.limit("10/minute")
async def register_verify(request: Request, body: RegisterVerifyBody, auth=Depends(get_current_auth)):
    user = _session_user(auth)
    if DEMO_MODE or auth.get("is_demo"):
        raise HTTPException(status_code=403, detail="Passkeys can't be added on the demo.")
    try:
        passkey = store.register_verify(user["id"], body.challenge_id, body.credential, body.name)
    except store.PasskeyError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    try:
        from ..email_service import is_email_configured, send_passkey_added_email
        if is_email_configured() and user.get("email"):
            send_passkey_added_email(user["email"], user.get("username") or "",
                                     APP_URL or f"{request.url.scheme}://{request.url.netloc}", passkey["name"])
    except Exception as exc:  # the passkey is added either way
        logger.info("passkey added email not sent (%s)", type(exc).__name__)
    return passkey


@router.put("/api/passkeys/{passkey_id}")
async def rename_passkey(passkey_id: int, body: RenameBody, auth=Depends(get_current_auth)):
    passkey = store.rename(_session_user(auth)["id"], passkey_id, body.name)
    if passkey is None:
        raise HTTPException(status_code=404, detail="Not found")
    return passkey


@router.delete("/api/passkeys/{passkey_id}", status_code=204)
async def remove_passkey(passkey_id: int, auth=Depends(get_current_auth)):
    if not store.remove(_session_user(auth)["id"], passkey_id):
        raise HTTPException(status_code=404, detail="Not found")
    return Response(status_code=204)
