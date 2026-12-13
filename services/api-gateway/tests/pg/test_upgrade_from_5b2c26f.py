"""An install of 5b2c26f (the release self-hosters run) upgrades in place: the gateway's start-up creates what is
new, keeps every row, and leaves no model column missing. Each task that adds a column or table extends this."""
from sqlalchemy import text

from .conftest import PG_URL
from .upgrade import missing_columns, old_install


def _start_gateway_on(engine, monkeypatch):
    """What the gateway's start-up does to its database (init_db without the default admin)."""
    import app.database as database
    from app.models import Base

    monkeypatch.setattr(database, "engine", engine)
    Base.metadata.create_all(bind=engine)
    database.run_migrations()
    return Base


def test_old_install_upgrades_without_losing_rows(pg_engine, monkeypatch):
    with old_install(PG_URL) as engine:
        Base = _start_gateway_on(engine, monkeypatch)
        _start_gateway_on(engine, monkeypatch)      # a second start changes nothing and does not fail
        with engine.connect() as conn:
            counts = {t: conn.execute(text(f"SELECT count(*) FROM {t}")).scalar()
                      for t in ("users", "recipes", "user_recipe_preferences", "meal_plan_entries")}
            pref = conn.execute(text("SELECT favorite, notes, times_cooked FROM user_recipe_preferences")).one()
            email = conn.execute(text("SELECT email FROM users WHERE username = 'sam'")).scalar()
        assert counts == {"users": 2, "recipes": 1, "user_recipe_preferences": 1, "meal_plan_entries": 1}
        assert tuple(pref) == (True, "less sugar", 3)
        assert email == "Sam@Example.com"                 # stored as typed; only the index ignores case
        assert missing_columns(engine, Base.metadata) == []


def test_old_install_gets_the_case_insensitive_email_index(pg_engine, monkeypatch):
    with old_install(PG_URL) as engine:
        _start_gateway_on(engine, monkeypatch)
        with engine.connect() as conn:
            names = {r[0] for r in conn.execute(text("SELECT indexname FROM pg_indexes WHERE tablename = 'users'"))}
        assert "ux_users_email_lower" in names
