import logging
import os
from datetime import datetime, timedelta

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy.orm import Session

from app.csv_export import generate_csv_content
from app.db import SessionLocal

logger = logging.getLogger(__name__)

BACKUP_ENABLED = os.getenv("BACKUP_ENABLED", "false").lower() == "true"
BACKUP_SCHEDULE = os.getenv("BACKUP_SCHEDULE", "0 2 * * *")
BACKUP_RETENTION_DAYS = int(os.getenv("BACKUP_RETENTION_DAYS", "7"))
BACKUP_PATH = os.getenv("BACKUP_PATH", "/app/backups")

def save_backup(db: Session):
    try:
        os.makedirs(BACKUP_PATH, exist_ok=True)

        csv_content = generate_csv_content(db)

        timestamp = datetime.now().strftime('%Y-%m-%d_%H%M%S')
        filename = f"pantrypal_backup_{timestamp}.csv"
        filepath = os.path.join(BACKUP_PATH, filename)

        with open(filepath, 'w', newline='', encoding='utf-8') as f:
            f.write(csv_content)

        logger.info(f"Backup saved successfully: {filename}")
        cleanup_old_backups()

    except Exception as e:
        logger.error(f"Backup failed: {str(e)}")

def cleanup_old_backups():
    try:
        if not os.path.exists(BACKUP_PATH):
            return

        cutoff_date = datetime.now() - timedelta(days=BACKUP_RETENTION_DAYS)

        for filename in os.listdir(BACKUP_PATH):
            if not filename.startswith("pantrypal_backup_") or not filename.endswith(".csv"):
                continue

            filepath = os.path.join(BACKUP_PATH, filename)
            file_mtime = datetime.fromtimestamp(os.path.getmtime(filepath))

            if file_mtime < cutoff_date:
                os.remove(filepath)
                logger.info(f"Deleted old backup: {filename}")

    except Exception as e:
        logger.error(f"Backup cleanup failed: {str(e)}")

def scheduled_backup():
    db = SessionLocal()
    try:
        save_backup(db)
    finally:
        db.close()

def start_backup_scheduler():
    """Start the nightly CSV backup when BACKUP_ENABLED is set (called once at start-up)."""

    if BACKUP_ENABLED:
        logger.info(f"Backup enabled with schedule: {BACKUP_SCHEDULE}")
        logger.info(f"Backup retention: {BACKUP_RETENTION_DAYS} days")
        logger.info(f"Backup path: {BACKUP_PATH}")

        scheduler = BackgroundScheduler()
        scheduler.add_job(
            scheduled_backup,
            trigger=CronTrigger.from_crontab(BACKUP_SCHEDULE),
            id='backup_job',
            name='Automated CSV Backup',
            replace_existing=True
        )
        scheduler.start()
        logger.info("Backup scheduler started")
    else:
        logger.info("Backup disabled")
