"""notifications routes (moved from main.py; no behaviour change)."""
import logging

from fastapi import APIRouter
from fastapi import HTTPException, Depends
from ..auth import get_current_auth

logger = logging.getLogger("app.main")  # the name these routes logged under before the split
router = APIRouter()

# ============================================================================
# NOTIFICATION PREFERENCES
# ============================================================================

_DEFAULT_NOTIFICATION_PREFS = {
    'notify_expired': True,
    'notify_tomorrow': True,
    'notify_soon': True,
    'notify_reminder': True,
    'notification_time': '09:00',
    'warning_threshold': 7,
    'critical_threshold': 3,
}

@router.get("/api/notifications/preferences")
async def get_notification_preferences(auth = Depends(get_current_auth)):
    """Get notification preferences for the current user"""
    from ..database import SessionLocal
    from ..models import NotificationPreferences
    user_id = auth.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        db = SessionLocal()
        try:
            row = db.query(NotificationPreferences).filter_by(user_id=user_id).first()
            if row:
                return {
                    'notify_expired': row.notify_expired,
                    'notify_tomorrow': row.notify_tomorrow,
                    'notify_soon': row.notify_soon,
                    'notify_reminder': row.notify_reminder,
                    'notification_time': row.notification_time,
                    'warning_threshold': row.warning_threshold,
                    'critical_threshold': row.critical_threshold,
                }
            return {**_DEFAULT_NOTIFICATION_PREFS}
        finally:
            db.close()
    except Exception as e:
        logger.error("Failed to get notification preferences: %s", e)
        raise HTTPException(status_code=500, detail="Failed to get preferences")

@router.post("/api/notifications/preferences")
async def save_notification_preferences(preferences: dict, auth = Depends(get_current_auth)):
    """Save notification preferences for the current user"""
    from ..database import SessionLocal
    from ..models import NotificationPreferences
    import uuid as _uuid
    user_id = auth.get("id")
    if not user_id:
        raise HTTPException(status_code=401, detail="Not authenticated")
    try:
        db = SessionLocal()
        try:
            row = db.query(NotificationPreferences).filter_by(user_id=user_id).first()
            if row:
                for key in _DEFAULT_NOTIFICATION_PREFS:
                    if key in preferences:
                        setattr(row, key, preferences[key])
            else:
                row = NotificationPreferences(
                    id=str(_uuid.uuid4()),
                    user_id=user_id,
                    notify_expired=preferences.get('notify_expired', True),
                    notify_tomorrow=preferences.get('notify_tomorrow', True),
                    notify_soon=preferences.get('notify_soon', True),
                    notify_reminder=preferences.get('notify_reminder', True),
                    notification_time=preferences.get('notification_time', '09:00'),
                    warning_threshold=preferences.get('warning_threshold', 7),
                    critical_threshold=preferences.get('critical_threshold', 3),
                )
                db.add(row)
            db.commit()
            return {'status': 'success', 'preferences': preferences}
        finally:
            db.close()
    except Exception as e:
        logger.error("Failed to save notification preferences: %s", e)
        raise HTTPException(status_code=500, detail="Failed to save preferences")
