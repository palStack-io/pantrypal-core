"""Passkeys for pantryPal sign-in: challenges and passkey rows (catch-up Task 14; ported from pantrypal_premium
6d1214c). The WebAuthn calls are the shared palStack passkey kit (`app/palstack_passkeys.py`, a copy; never edit the
copy, fix the kit and copy again).

Passkeys are OFF until WEBAUTHN_RP_ID names this server's domain: a passkey is bound to a domain for good, so there
is no default to guess (hosted defaults to localhost)."""
import logging
import os
import secrets
from datetime import datetime, timedelta
from typing import Optional

from sqlalchemy import delete

from . import palstack_passkeys as kit
from .models import OIDCConnection, PasskeyChallenge, User, UserPasskey
from .models import Session as SessionModel

PasskeyError = kit.PasskeyError


def SessionLocal():  # noqa: N802  (looked up at call time: tests swap app.database)
    from .database import SessionLocal as _session_local
    return _session_local()
PRODUCT = "pantrypal"


logger = logging.getLogger(__name__)
NOT_SET_UP = "Passkeys are not set up on this server."
_said_off = False


def _secret() -> str:
    return (os.getenv("WEBAUTHN_SECRET") or "").strip() or (os.getenv("SECRET_KEY") or "").strip()


def enabled() -> bool:
    """On only when settings() would succeed: a relying-party ID and a secret to sign challenges with."""
    return bool(os.getenv("WEBAUTHN_RP_ID", "").strip()) and bool(_secret())


def settings() -> kit.Settings:
    global _said_off
    rp_id = os.getenv("WEBAUTHN_RP_ID", "").strip()
    if not rp_id:
        if not _said_off:      # once per process, not on every sign-in page load
            logger.info("Passkeys are off: set WEBAUTHN_RP_ID (and WEBAUTHN_ORIGINS) to this server's address to use them.")
            _said_off = True
        raise PasskeyError(NOT_SET_UP)
    secret = _secret()
    origins = os.getenv("WEBAUTHN_ORIGINS", "").strip() or f"https://{rp_id}"
    try:
        return kit.Settings.from_values(rp_id, origins, os.getenv("WEBAUTHN_RP_NAME", "pantryPal"), secret)
    except ValueError:
        raise PasskeyError(NOT_SET_UP) from None


def _new_challenge(db, purpose: str, challenge: str, user_id: Optional[str] = None) -> str:
    db.query(PasskeyChallenge).filter(PasskeyChallenge.expires_at < datetime.utcnow()).delete()
    row = PasskeyChallenge(id=secrets.token_urlsafe(32), challenge=challenge, purpose=purpose, user_id=user_id,
                           expires_at=datetime.utcnow() + timedelta(seconds=kit.CHALLENGE_SECONDS))
    db.add(row)
    return row.id


def _take_challenge(db, challenge_id, purpose: str, user_id: Optional[str] = None) -> str:
    """Single use: deleted and committed whether or not the rest succeeds. One DELETE ... RETURNING, so two
    requests with the same challenge cannot both take it (the second finds nothing and gets EXPIRED, not a 500)."""
    if not (isinstance(challenge_id, str) and challenge_id):
        raise PasskeyError(kit.EXPIRED)
    row = db.execute(
        delete(PasskeyChallenge).where(PasskeyChallenge.id == challenge_id).returning(
            PasskeyChallenge.challenge, PasskeyChallenge.purpose, PasskeyChallenge.user_id, PasskeyChallenge.expires_at)
    ).first()
    db.commit()
    if row is None:
        raise PasskeyError(kit.EXPIRED)
    if not (row.purpose == purpose and row.expires_at >= datetime.utcnow() and row.user_id == user_id):
        raise PasskeyError(kit.EXPIRED)
    return row.challenge


def _public(p: UserPasskey) -> dict:
    return {"id": p.id, "name": p.name,
            "created_at": p.created_at.isoformat() if p.created_at else None,
            "last_used_at": p.last_used_at.isoformat() if p.last_used_at else None,
            "synced": bool(p.backed_up)}


def signin_options() -> dict:
    challenge, options = kit.signin_options(settings())
    db = SessionLocal()
    try:
        cid = _new_challenge(db, "signin", challenge)
        db.commit()
        return {"challenge_id": cid, "options": options}
    finally:
        db.close()


def signin_verify(challenge_id, credential) -> str:
    """Returns the id of the user whose passkey signed in."""
    db = SessionLocal()
    try:
        challenge = _take_challenge(db, challenge_id, "signin")
        cred_id = kit.credential_id_of(credential)
        p = db.query(UserPasskey).filter(UserPasskey.credential_id == cred_id).first() if cred_id else None
        if p is None:
            raise PasskeyError(kit.SIGNIN_FAILED)
        count, backed_up = kit.verify_signin(settings(), credential, challenge, p.public_key, p.sign_count,
                                             p.user_handle)
        p.sign_count = count
        p.backed_up = bool(p.backed_up or backed_up)
        p.last_used_at = datetime.utcnow()
        db.commit()
        return p.user_id
    finally:
        db.close()


def list_for(user_id: str) -> list:
    db = SessionLocal()
    try:
        rows = db.query(UserPasskey).filter(UserPasskey.user_id == user_id).order_by(UserPasskey.created_at,
                                                                                    UserPasskey.id).all()
        return [_public(p) for p in rows]
    finally:
        db.close()


def needs(user_id: str) -> str:
    """What adding a passkey asks for: the password, or (Google/Apple accounts, whose password is random) a recent
    sign-in."""
    db = SessionLocal()
    try:
        oidc = db.query(OIDCConnection).filter(OIDCConnection.user_id == user_id).first() is not None
        return "recent_sign_in" if oidc else "password"
    finally:
        db.close()


def session_age_minutes(session_token: Optional[str], user_id: Optional[str] = None) -> Optional[float]:
    """How long ago this session started, counted only for a live session belonging to `user_id`: a token from
    another account, or an expired one, never vouches for a recent sign-in."""
    if not session_token or not user_id:
        return None
    db = SessionLocal()
    try:
        s = (db.query(SessionModel)
             .filter(SessionModel.session_token == session_token, SessionModel.user_id == user_id,
                     SessionModel.expires_at > datetime.utcnow())
             .first())
        if s is None or s.created_at is None:
            return None
        return (datetime.utcnow() - s.created_at).total_seconds() / 60
    finally:
        db.close()


def register_options(user_id: str) -> dict:
    s = settings()
    db = SessionLocal()
    try:
        user = db.get(User, user_id)
        existing = [p.credential_id for p in db.query(UserPasskey).filter(UserPasskey.user_id == user_id).all()]
        challenge, options = kit.register_options(s, kit.user_handle(s, user_id, PRODUCT),
                                                  (user.email or user.username) if user else user_id, existing)
        cid = _new_challenge(db, "register", challenge, user_id=user_id)
        db.commit()
        return {"challenge_id": cid, "options": options}
    finally:
        db.close()


def register_verify(user_id: str, challenge_id, credential, name) -> dict:
    s = settings()
    db = SessionLocal()
    try:
        challenge = _take_challenge(db, challenge_id, "register", user_id=user_id)
        stored = kit.verify_register(s, credential, challenge)
        if db.query(UserPasskey).filter(UserPasskey.credential_id == stored["credential_id"]).first():
            raise PasskeyError("That passkey is already added.")
        p = UserPasskey(user_id=user_id, user_handle=kit.user_handle(s, user_id, PRODUCT), name=kit.clean_name(name),
                        **stored)
        db.add(p)
        db.commit()
        db.refresh(p)
        return _public(p)
    finally:
        db.close()


def rename(user_id: str, passkey_id: int, name) -> Optional[dict]:
    db = SessionLocal()
    try:
        p = db.query(UserPasskey).filter(UserPasskey.id == passkey_id, UserPasskey.user_id == user_id).first()
        if p is None:
            return None
        p.name = kit.clean_name(name)
        db.commit()
        return _public(p)
    finally:
        db.close()


def remove(user_id: str, passkey_id: int) -> bool:
    db = SessionLocal()
    try:
        n = db.query(UserPasskey).filter(UserPasskey.id == passkey_id, UserPasskey.user_id == user_id).delete()
        db.commit()
        return bool(n)
    finally:
        db.close()
