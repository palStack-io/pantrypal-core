"""user_admin routes (moved from main.py; no behaviour change)."""
import logging

from fastapi import APIRouter
from fastapi import HTTPException, Depends, Request, status
from typing import Optional
from pydantic import BaseModel, EmailStr
from ..auth import require_admin
from .. import pg_auth
from ..email_service import send_welcome_email, is_email_configured
from ..gateway_common import APP_URL, AUTH_MODE

logger = logging.getLogger("app.main")  # the name these routes logged under before the split
router = APIRouter()

class AdminUpdateUserRequest(BaseModel):
    email: Optional[EmailStr] = None
    full_name: Optional[str] = None
    is_active: Optional[bool] = None
    is_admin: Optional[bool] = None

class AdminResetPasswordRequest(BaseModel):
    new_password: str

class AdminCreateUserRequest(BaseModel):
    username: str
    email: EmailStr
    full_name: Optional[str] = None
    send_welcome_email: bool = True
    # A first password the admin chooses and passes on. The way in when email is off: with no email, a random
    # password nobody knows would leave the new member unable to sign in.
    password: Optional[str] = None


def _temporary_password() -> str:
    """16 random characters that always pass the password rule (it needs a number or a symbol; 16 letters and digits
    have none about 6% of the time, which made creating a user fail with a 500)."""
    import secrets
    import string
    alphabet = string.ascii_letters + string.digits
    while True:
        candidate = ''.join(secrets.choice(alphabet) for _ in range(16))
        if any(c.isdigit() for c in candidate):
            return candidate

# ============================================
# Admin Endpoints (add these)
# ============================================

@router.get("/api/admin/users")
async def list_all_users(auth = Depends(require_admin)):
    """List all users (admin only)"""
    users = pg_auth.list_users()
    return {
        "total": len(users),
        "users": users
    }

@router.get("/api/admin/users/{user_id}")
async def get_user_details(user_id: str, auth = Depends(require_admin)):
    """Get specific user details (admin only)"""
    user = pg_auth.get_user_by_id(user_id)

    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    return user

@router.patch("/api/admin/users/{user_id}")
async def update_user(
    user_id: str,
    user_data: AdminUpdateUserRequest,
    auth = Depends(require_admin)
):
    """Update user details (admin only)"""
    # Don't allow modifying yourself
    if user_id == auth["id"]:
        raise HTTPException(status_code=400, detail="Cannot modify your own account status")

    # Check user exists
    target_user = pg_auth.get_user_by_id(user_id)
    if not target_user:
        raise HTTPException(status_code=404, detail="User not found")

    changes_made = False

    # Update profile fields (email, full_name)
    if user_data.email is not None or user_data.full_name is not None:
        # Check email uniqueness if changing email
        if user_data.email is not None:
            existing = pg_auth.find_user_by_email(user_data.email)
            if existing and existing["id"] != user_id:
                raise HTTPException(status_code=400, detail="Email already in use")

        success = pg_auth.update_user_profile(
            user_id=user_id,
            email=user_data.email,
            full_name=user_data.full_name
        )
        if success:
            changes_made = True

    # Update status fields (is_active, is_admin)
    if user_data.is_active is not None or user_data.is_admin is not None:
        # If demoting from admin, check this isn't the last admin
        if user_data.is_admin is False and target_user.get("is_admin"):
            # Count current admins
            all_users = pg_auth.list_users()
            admin_count = sum(1 for u in all_users if u.get("is_admin"))
            if admin_count <= 1:
                raise HTTPException(
                    status_code=400,
                    detail="Cannot remove admin status from the last admin user"
                )

        success = pg_auth.update_user_status(
            user_id=user_id,
            is_active=user_data.is_active,
            is_admin=user_data.is_admin
        )
        if success:
            changes_made = True

    if not changes_made:
        return {"message": "No changes made"}

    return {"message": "User updated successfully"}

@router.post("/api/admin/users/{user_id}/resend-invite")
async def admin_resend_invite(
    user_id: str,
    request: Request,
    auth = Depends(require_admin)
):
    """Resend welcome/invite email with a fresh password reset link (admin only)"""
    if not is_email_configured():
        raise HTTPException(status_code=400, detail="Email is not configured on this server")

    user = pg_auth.get_user_by_id(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    try:
        base_url = str(request.base_url).rstrip("/")
        import os as _os
        app_url = _os.environ.get("APP_URL", "").rstrip("/")
        if app_url:
            base_url = app_url

        reset_token = pg_auth.create_password_reset_token(user["email"])
        if not reset_token:
            raise HTTPException(status_code=500, detail="Failed to create reset token")

        send_welcome_email(user["email"], user["username"], base_url, reset_token)
        return {"message": f"Invite resent to {user['email']}"}
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Failed to send invite: %s", e)
        raise HTTPException(status_code=500, detail="Failed to send invite")


@router.post("/api/admin/users/{user_id}/reset-password")
async def admin_reset_password(
    user_id: str,
    password_data: AdminResetPasswordRequest,
    auth = Depends(require_admin)
):
    """Set a member's password (admin only). Their other sessions end, so an old sign-in cannot outlive it."""
    if user_id == auth["id"]:
        raise HTTPException(status_code=400, detail="Change your own password in Settings, Security")
    try:
        success = pg_auth.update_user_password(user_id, password_data.new_password)
    except ValueError as exc:   # the password rule: say which, instead of a 500
        raise HTTPException(status_code=400, detail=str(exc))

    if not success:
        raise HTTPException(status_code=404, detail="User not found")
    ended = pg_auth.delete_user_sessions(user_id)
    logger.info("AUDIT admin_set_password admin_id=%s user_id=%s sessions_ended=%s", auth["id"], user_id, ended)

    return {"message": "Password reset successfully"}

@router.post("/api/admin/users")
async def create_user_by_admin(
    request: AdminCreateUserRequest,
    http_req: Request,
    auth = Depends(require_admin)
):
    """Create a new user (admin only)"""
    if AUTH_MODE not in ["full", "smart"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User creation not available in current auth mode"
        )

    # Check if username already exists using pg_auth helper
    if pg_auth.find_user_by_username(request.username):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username already exists"
        )

    # Check if email already exists using pg_auth helper
    if pg_auth.find_user_by_email(request.email):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already in use"
        )

    # The admin's chosen first password, or a random one the person replaces through the welcome email.
    if request.password is not None:
        try:
            pg_auth._validate_password_strength(request.password)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
    temp_password = request.password if request.password is not None else _temporary_password()

    try:
        # Create the user with the temporary password
        user = pg_auth.create_user(
            username=request.username,
            password=temp_password,
            email=request.email,
            full_name=request.full_name,
            is_admin=False
        )

        # Mark user as email verified (admin-created users don't need verification)
        pg_auth.mark_email_verified(user["id"])

        # Send welcome email with password reset link if email is configured
        if request.send_welcome_email and is_email_configured():
            try:
                # Use APP_URL if configured, otherwise fall back to request URL
                base_url = APP_URL or (http_req.url.scheme + "://" + http_req.url.netloc)

                # Create password reset token
                reset_token = pg_auth.create_password_reset_token(request.email)

                # Send ONE combined welcome email with password reset link
                send_welcome_email(request.email, request.username, base_url, reset_token)

                return {
                    "message": f"User {request.username} created successfully! Welcome email with password setup link sent.",
                    "email_sent": True,
                    "user": {
                        "id": user["id"],
                        "username": user["username"],
                        "email": user["email"],
                        "full_name": user.get("full_name")
                    }
                }
            except Exception as e:
                print(f"Failed to send welcome email: {e}")
                # User created but email failed
                return {
                    "message": f"User {request.username} created, but failed to send welcome email.",
                    "email_sent": False,
                    "user": {
                        "id": user["id"],
                        "username": user["username"],
                        "email": user["email"],
                        "full_name": user.get("full_name")
                    }
                }
        else:
            # Email not configured or not requested
            return {
                "message": f"User {request.username} created successfully!",
                "email_sent": False,
                "user": {
                    "id": user["id"],
                    "username": user["username"],
                    "email": user["email"],
                    "full_name": user.get("full_name")
                }
            }

    except Exception as e:
        logger.error("Failed to create user: %s", e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create user"
        )

@router.delete("/api/admin/users/{user_id}")
async def delete_user_account(user_id: str, auth = Depends(require_admin)):
    """Delete user account (admin only)"""
    # Don't allow deleting yourself
    if user_id == auth["id"]:
        raise HTTPException(status_code=400, detail="Cannot delete your own account")

    success = pg_auth.delete_user(user_id)

    if not success:
        raise HTTPException(status_code=404, detail="User not found")

    return {"message": "User deleted successfully"}

@router.get("/api/admin/stats")
async def get_admin_stats(auth = Depends(require_admin)):
    """Get system statistics (admin only)"""
    users = pg_auth.list_users()
    
    total_users = len(users)
    active_users = sum(1 for u in users if u["is_active"])
    inactive_users = total_users - active_users
    admin_users = sum(1 for u in users if u["is_admin"])
    
    return {
        "total_users": total_users,
        "active_users": active_users,
        "inactive_users": inactive_users,
        "admin_users": admin_users
    }
