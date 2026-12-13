"""users routes (moved from main.py; no behaviour change)."""
import logging

from fastapi import APIRouter
from fastapi import HTTPException, Depends, Request
from typing import Optional
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy.orm import Session
from ..auth import get_current_auth, get_current_user, require_admin
from ..database import get_db
from .. import pg_auth
from ..email_service import send_verification_email, is_email_configured
from ..gateway_common import APP_URL

logger = logging.getLogger("app.main")  # the name these routes logged under before the split
router = APIRouter()

# ============================================================================
# USER MANAGEMENT ENDPOINTS (Admin only)
# ============================================================================

@router.get("/api/users")
async def list_users(auth = Depends(require_admin)):
    """List all users (admin only)"""
    try:
        users = pg_auth.list_users()
        return {"users": users, "total": len(users)}
    except Exception as e:
        logger.error("Failed to list users: %s", e)
        raise HTTPException(status_code=500, detail="Failed to list users")


class UpdateProfileRequest(BaseModel):
    username: Optional[str] = None
    email: Optional[EmailStr] = None
    full_name: Optional[str] = None
    timezone: Optional[str] = None

class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


@router.get("/api/users/me")
async def get_my_profile(auth = Depends(get_current_auth)):
    """Get current user's profile"""
    if auth.get("type") != "session":
        raise HTTPException(status_code=403, detail="Profile only available for logged-in users")

    from ..database import SessionLocal
    from ..models import User as UserModel
    db = SessionLocal()
    try:
        user = db.query(UserModel).filter(UserModel.id == auth["id"]).first()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        return {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "full_name": user.full_name,
            "is_admin": user.is_admin,
            "timezone": user.timezone,
        }
    finally:
        db.close()

@router.patch("/api/users/me")
async def update_my_profile(
    request: Request,
    profile: UpdateProfileRequest,
    auth = Depends(get_current_auth)
):
    """Update current user's profile (username, email, full name)"""
    if auth.get("type") != "session":
        raise HTTPException(status_code=403, detail="Profile update only available for logged-in users")

    # Validate username if provided
    if profile.username is not None and len(profile.username.strip()) < 3:
        raise HTTPException(status_code=400, detail="Username must be at least 3 characters")

    # Check if any updates provided
    if profile.username is None and profile.email is None and profile.full_name is None and profile.timezone is None:
        return {"message": "No changes made"}

    # Use pg_auth helper to update profile (handles uniqueness checks). A changed email address loses its
    # verified state; when email is set up, a confirmation link goes to the new address.
    before = pg_auth.get_user_by_id(auth["id"])
    try:
        success = pg_auth.update_user_profile(
            user_id=auth["id"],
            username=profile.username,
            email=profile.email,
            full_name=profile.full_name,
            timezone=profile.timezone,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if not success:
        raise HTTPException(status_code=404, detail="User not found")

    after = pg_auth.get_user_by_id(auth["id"]) or {}
    email_changed = bool(before and after.get("email")
                         and (before.get("email") or "").lower() != after["email"].lower())
    if email_changed and is_email_configured():
        try:
            base_url = APP_URL or (request.url.scheme + "://" + request.url.netloc)
            token = pg_auth.create_email_verification_token(auth["id"])
            send_verification_email(after["email"], after.get("username") or "", token, base_url)
        except Exception as e:
            logger.warning("Failed to send verification email after an email change: %s", e)
            return {"message": "Profile updated, but the confirmation email could not be sent.",
                    "email_verification_sent": False}
        return {"message": "Profile updated. Check your new email address for a link to confirm it.",
                "email_verification_sent": True}
    return {"message": "Profile updated successfully"}

@router.post("/api/users/me/change-password")
async def change_my_password(
    password_data: ChangePasswordRequest,
    auth = Depends(get_current_auth)
):
    """Change current user's password"""
    if auth.get("type") != "session":
        raise HTTPException(status_code=403, detail="Password change only available for logged-in users")

    # Verify current password using pg_auth helper
    user = pg_auth.authenticate_user(auth["username"], password_data.current_password)
    if not user:
        logger.warning("AUDIT failed_password_change user_id=%s username=%s", auth["id"], auth["username"])
        raise HTTPException(status_code=400, detail="Current password is incorrect")

    # Update password using pg_auth helper
    try:
        success = pg_auth.update_user_password(auth["id"], password_data.new_password)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    if not success:
        raise HTTPException(status_code=404, detail="User not found")

    logger.info("AUDIT password_changed user_id=%s username=%s", auth["id"], auth["username"])
    return {"message": "Password changed successfully"}


# ============================================
# Cooking preferences (catch-up Task 12; ported from pantrypal_premium 6d1214c)
# ============================================

def _short_words(values, what: str):
    if values is None:
        return values
    if len(values) > 30:
        raise ValueError(f"Up to 30 {what}")
    out = []
    for v in values:
        v = str(v).strip()
        if not v or len(v) > 40:
            raise ValueError(f"Each of the {what} is 1 to 40 characters")
        out.append(v)
    return out


class CookingPreferencesUpdate(BaseModel):
    dietary: Optional[list] = None
    allergens: Optional[list] = None
    cuisines: Optional[list] = None
    skill_level: Optional[str] = Field(None, max_length=20)
    max_cook_time: Optional[int] = Field(None, ge=1, le=1440)

    @field_validator("dietary", "allergens", "cuisines")
    @classmethod
    def _lists(cls, v, info):
        return _short_words(v, info.field_name)


def _prefs_dict(prefs) -> dict:
    if not prefs:
        return {"dietary": [], "allergens": [], "cuisines": [], "skill_level": None, "max_cook_time": None}
    return {"dietary": prefs.dietary or [], "allergens": prefs.allergens or [], "cuisines": prefs.cuisines or [],
            "skill_level": prefs.skill_level, "max_cook_time": prefs.max_cook_time}


@router.get("/api/user/cooking-preferences")
async def get_cooking_preferences(current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    """Your own allergens and diet. The meal planner leaves out recipes with anyone's allergen."""
    from ..models import UserCookingPreferences
    return _prefs_dict(db.query(UserCookingPreferences).filter(UserCookingPreferences.user_id == current_user.id).first())


@router.put("/api/user/cooking-preferences")
async def update_cooking_preferences(body: CookingPreferencesUpdate, current_user=Depends(get_current_user),
                                     db: Session = Depends(get_db)):
    from datetime import datetime as _dt
    from ..models import User as UserModel, UserCookingPreferences
    if db.get(UserModel, current_user.id) is None:
        # Sign-in off, or an API key: there is no person to keep these for.
        raise HTTPException(status_code=400, detail="Sign in to save your allergies and diet.")
    prefs = db.query(UserCookingPreferences).filter(UserCookingPreferences.user_id == current_user.id).first()
    if not prefs:
        prefs = UserCookingPreferences(user_id=current_user.id)
        db.add(prefs)
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(prefs, field, value)
    prefs.updated_at = _dt.utcnow()
    db.commit()
    db.refresh(prefs)
    return _prefs_dict(prefs)
