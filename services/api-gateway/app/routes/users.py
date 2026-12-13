"""users routes (moved from main.py; no behaviour change)."""
import logging

from fastapi import APIRouter
from fastapi import HTTPException, Depends, Request
from typing import Optional
from pydantic import BaseModel, EmailStr
from ..auth import get_current_auth, require_admin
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

@router.delete("/api/users/{user_id}")
async def delete_user(user_id: int, auth = Depends(require_admin)):
    """Delete a user (admin only)"""
    try:
        # Prevent deleting yourself
        if auth.get("user_id") == user_id:
            raise HTTPException(status_code=400, detail="Cannot delete your own account")
        
        success = pg_auth.delete_user(user_id)
        if not success:
            raise HTTPException(status_code=404, detail="User not found")
        return {"message": "User deleted successfully", "user_id": user_id}
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Failed to delete user %s: %s", user_id, e)
        raise HTTPException(status_code=500, detail="Failed to delete user")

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
