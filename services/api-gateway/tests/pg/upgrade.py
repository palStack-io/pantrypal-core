"""Helpers for the upgrade tests: a throwaway database on the PG_TEST_URL server, loaded with an old install."""
import uuid
from contextlib import contextmanager
from pathlib import Path

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url

FIXTURES = Path(__file__).resolve().parent / "fixtures"


@contextmanager
def old_install(server_url: str, release: str = "5b2c26f"):
    """Yield an engine on a new database holding the schema and rows of a `release` install; drop it after."""
    name = f"pp_upgrade_{uuid.uuid4().hex[:12]}"
    admin = create_engine(server_url, isolation_level="AUTOCOMMIT")
    engine = create_engine(make_url(server_url).set(database=name), pool_pre_ping=True)
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    try:
        for part in (f"schema_{release}.sql", f"rows_{release}.sql"):
            raw = engine.raw_connection()          # pg_dump output sets search_path for its own session only
            try:
                with raw.cursor() as cur:
                    cur.execute((FIXTURES / part).read_text())
                raw.commit()
            finally:
                raw.close()
        engine.dispose()                           # later sessions start with the default search_path
        yield engine
    finally:
        engine.dispose()
        with admin.connect() as conn:
            conn.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))
        admin.dispose()


def missing_columns(engine, metadata):
    """Model columns the database does not have, as 'table.column' (empty when the schema caught up)."""
    insp = inspect(engine)
    tables = set(insp.get_table_names())
    out = []
    for table in metadata.sorted_tables:
        if table.name not in tables:
            out.append(f"{table.name} (table)")
            continue
        have = {c["name"] for c in insp.get_columns(table.name)}
        out += [f"{table.name}.{c.name}" for c in table.columns if c.name not in have]
    return out
