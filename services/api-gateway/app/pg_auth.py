"""
PostgreSQL-based authentication module
Replaces SQLite user_db.py with PostgreSQL + SQLAlchemy
"""
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from passlib.context import CryptContext
from datetime import datetime, timedelta
from typing import Optional, Dict
import os
import secrets

from .database import SessionLocal
from .models import User, Session as SessionModel, PasswordResetToken, EmailVerificationToken

# Password hashing context
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def _validate_password_strength(password: str) -> None:
    """Raise ValueError if password doesn't meet minimum requirements."""
    if len(password) < 8:
        raise ValueError("Password must be at least 8 characters long")
    if not any(c.isdigit() or not c.isalpha() for c in password):
        raise ValueError("Password must contain at least one number or symbol")


def hash_password(password: str) -> str:
    """Hash a password using bcrypt"""
    return pwd_context.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a password against its hash"""
    return pwd_context.verify(plain_password, hashed_password)


def create_user(
    username: str,
    password: str,
    email: Optional[str] = None,
    full_name: Optional[str] = None,
    is_admin: bool = False,
    is_demo: bool = False
) -> Dict:
    """Create a new user in PostgreSQL"""
    db = SessionLocal()
    try:
        # Check if username already exists
        existing = db.query(User).filter(User.username == username).first()
        if existing:
            raise ValueError("Username already exists")

        # A blank address is no address, so it never collides with another blank one.
        email = (email or "").strip() or None
        # Check if email already exists, ignoring case (the unique index on lower(email) backs this up)
        if email:
            existing_email = db.query(User).filter(func.lower(User.email) == email.lower()).first()
            if existing_email:
                raise ValueError("Email already exists")

        # Enforce password strength for non-demo, non-admin-seed accounts
        if password:
            _validate_password_strength(password)

        # Create user
        user = User(
            username=username,
            password_hash=hash_password(password),
            email=email,
            full_name=full_name,
            is_admin=is_admin,
            is_demo=is_demo,
            is_active=True,
            email_verified=False,
            created_at=datetime.utcnow()
        )
        db.add(user)
        try:
            db.commit()
        except IntegrityError:
            # Another request took the username or address between the check and the insert.
            db.rollback()
            raise ValueError("Username or email already exists")
        db.refresh(user)

        return {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "is_admin": user.is_admin,
            "is_demo": user.is_demo,
            "created_at": user.created_at.isoformat()
        }
    finally:
        db.close()


def mark_onboarding_done(user_id: str) -> bool:
    """Mark onboarding as completed for a user"""
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if user:
            user.onboarding_done = True
            db.commit()
            return True
        return False
    finally:
        db.close()


def authenticate_user(username: str, password: str) -> Optional[Dict]:
    """
    Authenticate a user with username or email and password.
    Returns user info if successful, None otherwise.
    """
    db = SessionLocal()
    try:
        # Allow login with either username or email
        user = db.query(User).filter(User.username == username).first()
        if not user:
            user = db.query(User).filter(func.lower(User.email) == username.strip().lower()).first()

        if not user:
            return None

        if not user.is_active:
            return None

        if not verify_password(password, user.password_hash):
            return None

        # Update last login
        user.last_login_at = datetime.utcnow()
        db.commit()

        return {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "is_admin": user.is_admin,
            "is_demo": user.is_demo,
            "onboarding_done": user.onboarding_done
        }
    finally:
        db.close()


def login_payload_for(user_id: str) -> Optional[Dict]:
    """The same user payload as authenticate_user, for a sign-in that already proved who it is (a passkey).
    None for a missing or inactive account, so a switched-off account cannot sign in with a passkey either."""
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user or not user.is_active:
            return None
        user.last_login_at = datetime.utcnow()
        db.commit()
        return {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "is_admin": user.is_admin,
            "is_demo": user.is_demo,
            "onboarding_done": user.onboarding_done,
        }
    finally:
        db.close()


def create_session(
    user_id: str,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None,
    expires_in_days: int = 30,
    expires_in_minutes: Optional[int] = None
) -> str:
    """Create a new session for a user

    Args:
        expires_in_minutes: If set, overrides expires_in_days (used for demo accounts)
    """
    db = SessionLocal()
    try:
        session_token = secrets.token_urlsafe(32)
        created_at = datetime.utcnow()

        if expires_in_minutes is not None:
            expires_at = created_at + timedelta(minutes=expires_in_minutes)
        else:
            expires_at = created_at + timedelta(days=expires_in_days)

        session = SessionModel(
            user_id=user_id,
            session_token=session_token,
            created_at=created_at,
            expires_at=expires_at,
            last_used_at=created_at,
            ip_address=ip_address,
            user_agent=user_agent
        )
        db.add(session)
        db.commit()

        return session_token
    finally:
        db.close()


def validate_session(session_token: str) -> Optional[Dict]:
    """
    Validate a session token and return user info
    Updates last_used_at timestamp
    """
    db = SessionLocal()
    try:
        session = db.query(SessionModel).filter(
            SessionModel.session_token == session_token
        ).first()

        if not session:
            return None

        # Check if session expired
        if datetime.utcnow() > session.expires_at:
            # Delete expired session
            db.delete(session)
            db.commit()
            return None

        # Get user
        user = db.query(User).filter(User.id == session.user_id).first()

        if not user or not user.is_active:
            return None

        # Update last used and slide the expiry window so active users
        # stay logged in without manual re-authentication.
        now = datetime.utcnow()
        session.last_used_at = now
        # Only slide if the remaining lifetime is less than half the full window
        # (avoids a DB write on every request when the session is fresh).
        remaining = (session.expires_at - now).total_seconds()
        if remaining < 15 * 24 * 3600:  # less than 15 days left
            session.expires_at = now + timedelta(days=30)
        db.commit()

        return {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "is_admin": user.is_admin,
            "is_demo": user.is_demo,
            "onboarding_done": user.onboarding_done
        }
    finally:
        db.close()


def delete_session(session_token: str) -> bool:
    """Delete a session (logout)"""
    db = SessionLocal()
    try:
        session = db.query(SessionModel).filter(
            SessionModel.session_token == session_token
        ).first()

        if session:
            db.delete(session)
            db.commit()
            return True
        return False
    finally:
        db.close()


def delete_user_sessions(user_id: str) -> int:
    """Delete all sessions for a user"""
    db = SessionLocal()
    try:
        count = db.query(SessionModel).filter(
            SessionModel.user_id == user_id
        ).delete()
        db.commit()
        return count
    finally:
        db.close()


def list_users() -> list:
    """List all users (without password hashes)"""
    db = SessionLocal()
    try:
        users = db.query(User).all()
        return [{
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "is_active": user.is_active,
            "is_admin": user.is_admin,
            "is_demo": user.is_demo,
            "created_at": user.created_at.isoformat() if user.created_at else None,
            "last_login_at": user.last_login_at.isoformat() if user.last_login_at else None,
            "email_verified": user.email_verified
        } for user in users]
    finally:
        db.close()


def update_user_password(user_id: str, new_password: str) -> bool:
    """Update user password"""
    _validate_password_strength(new_password)
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if user:
            user.password_hash = hash_password(new_password)
            db.commit()
            return True
        return False
    finally:
        db.close()


def delete_user(user_id: str) -> bool:
    """Delete a user (cascades to sessions)"""
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if user:
            db.delete(user)
            db.commit()
            return True
        return False
    finally:
        db.close()


def create_password_reset_token(email: str) -> Optional[str]:
    """
    Create a password reset token for a user by email
    Returns token if user found, None otherwise
    """
    db = SessionLocal()
    try:
        if not email or not email.strip():
            return None
        user = db.query(User).filter(func.lower(User.email) == email.strip().lower()).first()
        if not user:
            return None

        token = secrets.token_urlsafe(32)
        created_at = datetime.utcnow()
        expires_at = created_at + timedelta(hours=1)

        reset_token = PasswordResetToken(
            user_id=user.id,
            token=token,
            created_at=created_at,
            expires_at=expires_at,
            used=False
        )
        db.add(reset_token)
        db.commit()

        return token
    finally:
        db.close()


def use_reset_token(token: str, new_password: str) -> bool:
    """
    Validate and use a password reset token to change password
    Returns True if successful, False if token invalid/expired
    """
    db = SessionLocal()
    try:
        reset = db.query(PasswordResetToken).filter(
            PasswordResetToken.token == token
        ).first()

        if not reset or reset.used:
            return False

        # Check if expired
        if datetime.utcnow() > reset.expires_at:
            return False

        # Update password
        user = db.query(User).filter(User.id == reset.user_id).first()
        if not user:
            return False

        user.password_hash = hash_password(new_password)
        reset.used = True
        db.commit()

        return True
    finally:
        db.close()


def create_email_verification_token(user_id: str) -> str:
    """Create an email verification token for a user"""
    db = SessionLocal()
    try:
        token = secrets.token_urlsafe(32)
        created_at = datetime.utcnow()
        expires_at = created_at + timedelta(hours=24)

        verification_token = EmailVerificationToken(
            user_id=user_id,
            token=token,
            created_at=created_at,
            expires_at=expires_at,
            used=False
        )
        db.add(verification_token)
        db.commit()

        return token
    finally:
        db.close()


def verify_email_token(token: str) -> bool:
    """
    Validate and use an email verification token
    Returns True if successful, False if token invalid/expired
    """
    db = SessionLocal()
    try:
        verification = db.query(EmailVerificationToken).filter(
            EmailVerificationToken.token == token
        ).first()

        if not verification or verification.used:
            return False

        # Check if expired
        if datetime.utcnow() > verification.expires_at:
            return False

        # Mark email as verified
        user = db.query(User).filter(User.id == verification.user_id).first()
        if not user:
            return False

        user.email_verified = True
        verification.used = True
        db.commit()

        return True
    finally:
        db.close()


def get_user_by_id(user_id: str) -> Optional[Dict]:
    """Get user by ID"""
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            return None

        return {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "is_active": user.is_active,
            "is_admin": user.is_admin,
            "is_demo": user.is_demo,
            "email_verified": user.email_verified
        }
    finally:
        db.close()


def is_email_verified(user_id: str) -> bool:
    """Check if user's email is verified"""
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        return user.email_verified if user else False
    finally:
        db.close()


def mark_email_verified(user_id: str) -> bool:
    """Mark user's email as verified"""
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if user:
            user.email_verified = True
            db.commit()
            return True
        return False
    finally:
        db.close()


def update_user_profile(user_id: str, username: Optional[str] = None, email: Optional[str] = None, full_name: Optional[str] = None, timezone: Optional[str] = None) -> bool:
    """Update user profile"""
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            return False

        if username is not None:
            # Check if username already exists (for another user)
            existing = db.query(User).filter(User.username == username, User.id != user_id).first()
            if existing:
                raise ValueError("Username already exists")
            user.username = username

        if email is not None and email.strip().lower() != (user.email or "").strip().lower():
            email = email.strip()
            # Check if email already exists (for another user), ignoring case
            existing = db.query(User).filter(func.lower(User.email) == email.lower(), User.id != user_id).first()
            if existing:
                raise ValueError("Email already exists")
            # A new address is not verified until its owner confirms it. Links sent to the old address stop
            # working, so none of them can confirm the new one.
            user.email = email
            user.email_verified = False
            db.query(EmailVerificationToken).filter(
                EmailVerificationToken.user_id == user_id,
                EmailVerificationToken.used == False,  # noqa: E712
            ).update({EmailVerificationToken.used: True}, synchronize_session=False)
            # Password reset links sent to the old address stop working too.
            db.query(PasswordResetToken).filter(
                PasswordResetToken.user_id == user_id,
                PasswordResetToken.used == False,  # noqa: E712
            ).update({PasswordResetToken.used: True}, synchronize_session=False)
        elif email is not None and email != user.email:
            # Same address, different letter case: keep it verified.
            user.email = email.strip()

        if full_name is not None:
            user.full_name = full_name

        if timezone is not None:
            user.timezone = timezone

        db.commit()
        return True
    finally:
        db.close()


def update_user_status(user_id: str, is_active: Optional[bool] = None, is_admin: Optional[bool] = None) -> bool:
    """Update user status (admin only)"""
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            return False

        if is_active is not None:
            user.is_active = is_active

        if is_admin is not None:
            user.is_admin = is_admin

        db.commit()
        return True
    finally:
        db.close()


def find_user_by_email(email: str) -> Optional[Dict]:
    """Find the user with this email address, ignoring case (the same rule the uniqueness check uses)."""
    if not email or not email.strip():
        return None
    db = SessionLocal()
    try:
        user = db.query(User).filter(func.lower(User.email) == email.strip().lower()).first()
        if not user:
            return None

        return {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "is_active": user.is_active,
            "is_admin": user.is_admin,
            "is_demo": user.is_demo,
            "email_verified": user.email_verified
        }
    finally:
        db.close()


def find_user_by_username(username: str) -> Optional[Dict]:
    """Find user by username"""
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.username == username).first()
        if not user:
            return None

        return {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "is_active": user.is_active,
            "is_admin": user.is_admin,
            "is_demo": user.is_demo,
            "email_verified": user.email_verified
        }
    finally:
        db.close()


INSECURE_ADMIN_PASSWORDS = {"", "admin", "admin12345", "password", "changeme", "change_me"}


def admin_bootstrap_password() -> Optional[str]:
    """The first admin's password from ADMIN_DEFAULT_PASSWORD, or None if it is unset or a published default."""
    password = os.getenv("ADMIN_DEFAULT_PASSWORD", "").strip()
    lowered = password.lower()
    if lowered in INSECURE_ADMIN_PASSWORDS or lowered.startswith(("changeme", "change_me")) or len(password) < 12:
        return None
    return password


def create_default_admin():
    """Create the first admin from ADMIN_DEFAULT_PASSWORD if no users exist. Never uses a built-in password."""
    password = admin_bootstrap_password()
    if password is None:
        print("❌ ADMIN_DEFAULT_PASSWORD is unset, too short (under 12 characters) or a published default; "
              "no admin account was created. Set it in .env and restart.")
        return
    db = SessionLocal()
    try:
        count = db.query(User).count()

        if count == 0:
            user = User(
                username="admin",
                password_hash=hash_password(password),
                email=None,
                full_name="Administrator",
                is_admin=True,
                is_active=True,
                email_verified=True,
                created_at=datetime.utcnow()
            )
            db.add(user)
            db.commit()
            print("✅ Created the admin account (username: admin, password from ADMIN_DEFAULT_PASSWORD)")
    finally:
        db.close()


# ============================================================================
# OIDC Functions
# ============================================================================

def find_oidc_connection(provider: str, provider_user_id: str) -> Optional[Dict]:
    """Find OIDC connection by provider and provider user ID"""
    from .models import OIDCConnection
    db = SessionLocal()
    try:
        oidc_conn = db.query(OIDCConnection).filter(
            OIDCConnection.provider == provider,
            OIDCConnection.provider_user_id == provider_user_id
        ).first()

        if not oidc_conn:
            return None

        user = db.query(User).filter(User.id == oidc_conn.user_id).first()
        if not user:
            return None

        return {
            "id": oidc_conn.id,
            "user_id": oidc_conn.user_id,
            "provider": oidc_conn.provider,
            "provider_user_id": oidc_conn.provider_user_id,
            "email": oidc_conn.email,
            "username": user.username,
            "is_active": user.is_active
        }
    finally:
        db.close()


def create_oidc_connection(user_id: str, provider: str, provider_user_id: str, email: Optional[str] = None) -> Dict:
    """Create a new OIDC connection for a user"""
    from .models import OIDCConnection
    db = SessionLocal()
    try:
        oidc_conn = OIDCConnection(
            user_id=user_id,
            provider=provider,
            provider_user_id=provider_user_id,
            email=email,
            created_at=datetime.utcnow(),
            last_login_at=datetime.utcnow()
        )
        db.add(oidc_conn)
        db.commit()
        db.refresh(oidc_conn)

        return {
            "id": oidc_conn.id,
            "user_id": oidc_conn.user_id,
            "provider": oidc_conn.provider,
            "provider_user_id": oidc_conn.provider_user_id,
            "email": oidc_conn.email
        }
    finally:
        db.close()


def update_oidc_last_login(provider: str, provider_user_id: str):
    """Update last login time for an OIDC connection"""
    from .models import OIDCConnection
    db = SessionLocal()
    try:
        oidc_conn = db.query(OIDCConnection).filter(
            OIDCConnection.provider == provider,
            OIDCConnection.provider_user_id == provider_user_id
        ).first()

        if oidc_conn:
            oidc_conn.last_login_at = datetime.utcnow()
            db.commit()
    finally:
        db.close()


def create_user_from_oidc(username: str, email: Optional[str], full_name: Optional[str] = None,
                          email_verified: bool = False) -> Dict:
    """
    Create a new user from OIDC authentication
    Password is set to a random value since OIDC users don't use password auth
    """
    random_password = secrets.token_urlsafe(32)

    db = SessionLocal()
    try:
        user = User(
            username=username,
            password_hash=hash_password(random_password),
            email=email,
            full_name=full_name,
            is_active=True,
            is_admin=False,
            email_verified=bool(email and email_verified),  # only what the provider confirmed
            created_at=datetime.utcnow()
        )
        db.add(user)
        db.commit()
        db.refresh(user)

        return {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "is_active": True,
            "is_admin": False,
            "email_verified": user.email_verified
        }
    finally:
        db.close()


def can_auto_link(existing_user: Optional[Dict], provider_email_verified) -> bool:
    """A sign-in from an identity provider may join an existing account by email only when both sides have
    confirmed that address (the provider says it verified it, and the account's owner verified it here) and the
    account is not disabled."""
    return bool(existing_user and existing_user.get("is_active") and claim_is_true(provider_email_verified)
                and existing_user.get("email_verified"))


def claim_is_true(value) -> bool:
    """email_verified arrives as a JSON boolean from most providers and as the string "true" from some (Apple)."""
    return value is True or (isinstance(value, str) and value.strip().lower() == "true")


# Note: create_default_admin() is called from database.init_db() after tables are created
