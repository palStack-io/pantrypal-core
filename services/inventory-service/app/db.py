import os

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.models import Base

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise ValueError(
        "DATABASE_URL environment variable is required. "
        "Example: postgresql://pantrypal:yourpassword@postgres:5432/pantrypal"
    )
engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base.metadata.create_all(bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def run_migrations():
    """Add columns introduced after initial schema creation."""
    from sqlalchemy import text
    with engine.connect() as conn:
        conn.execute(text(
            "ALTER TABLE items ADD COLUMN IF NOT EXISTS qr_label_generated BOOLEAN DEFAULT FALSE"
        ))
        conn.execute(text(
            "ALTER TABLE categories ADD COLUMN IF NOT EXISTS user_defined BOOLEAN DEFAULT FALSE"
        ))
        conn.commit()
