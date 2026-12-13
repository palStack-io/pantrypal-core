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
        # Amounts and dates (catch-up Task 4); the new tables are made by create_all.
        for column, kind in (("unit", "VARCHAR"), ("package_quantity", "DOUBLE PRECISION"), ("package_unit", "VARCHAR"),
                             ("date_kind", "VARCHAR"), ("date_source", "VARCHAR"), ("foodkeeper_id", "INTEGER"),
                             ("opened_on", "DATE"), ("frozen_on", "DATE"), ("prev_state", "VARCHAR"),
                             ("picture_hidden", "BOOLEAN DEFAULT FALSE")):
            conn.execute(text(f"ALTER TABLE items ADD COLUMN IF NOT EXISTS {column} {kind}"))
        # Store aisles and offline adds (catch-up Task 11): nullable, so existing rows stay "any store", aisle guessed.
        # NULL client_ids never clash in a unique index, so old rows survive it.
        for column, kind in (("store_id", "INTEGER"), ("aisle", "VARCHAR"), ("client_id", "VARCHAR(64)")):
            conn.execute(text(f"ALTER TABLE shopping_list ADD COLUMN IF NOT EXISTS {column} {kind}"))
        conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ux_shopping_list_client ON shopping_list (client_id)"))
        conn.commit()
