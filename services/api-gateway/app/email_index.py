"""One email address per account, whatever its letter case, enforced by the database.

Start-up calls ensure_lower_email_index(). An install from before this rule may already hold two accounts whose
addresses differ only in case; then the index cannot be made. Start-up must not fail for that, so the account ids
are logged for the admin (change one account's email or delete it, then restart) and the index is skipped.
"""
import logging

from sqlalchemy import text

logger = logging.getLogger("pantrypal.email_index")

INDEX_NAME = "ux_users_email_lower"


def ensure_lower_email_index(conn) -> bool:
    """Create the unique index on lower(email) unless case duplicates exist. True when the index is in place."""
    try:
        rows = conn.execute(text(
            "SELECT lower(email) AS address, id, username FROM users "
            "WHERE email IS NOT NULL AND lower(email) IN ("
            "  SELECT lower(email) FROM users WHERE email IS NOT NULL GROUP BY lower(email) HAVING count(*) > 1"
            ") ORDER BY lower(email), id"
        )).fetchall()
        if rows:
            groups = {}
            for address, user_id, username in rows:
                groups.setdefault(address, []).append(f"{user_id} ({username})")
            for accounts in groups.values():
                logger.warning(
                    "Accounts %s use the same email address in different letter case. The unique email index "
                    "was not added. To fix it, an admin changes the email of all but one of these accounts (or "
                    "deletes the extra ones), then restarts pantryPal.",
                    ", ".join(accounts),
                )
            conn.rollback()
            return False
        conn.execute(text(f"CREATE UNIQUE INDEX IF NOT EXISTS {INDEX_NAME} ON users (lower(email))"))
        conn.commit()
        return True
    except Exception as e:  # never stop start-up over this index
        conn.rollback()
        logger.warning("Could not check or add the unique email index: %s", e)
        return False
