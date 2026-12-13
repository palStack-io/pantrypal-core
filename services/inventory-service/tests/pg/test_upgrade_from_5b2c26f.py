"""An install of 5b2c26f upgrades in place: the inventory service's start-up keeps every row and leaves no model
column missing. Each task that adds an inventory column or table extends this."""
from sqlalchemy import text

from app import db as app_db
from app import main

from .conftest import upgrade


def _start_inventory_on(engine, monkeypatch):
    """What the service's start-up does to its database (create_all, run_migrations, the seeds)."""
    monkeypatch.setattr(app_db, "engine", engine)     # run_migrations() reads the engine from app.db
    main.Base.metadata.create_all(bind=engine)
    main.run_migrations()
    from sqlalchemy.orm import sessionmaker
    db = sessionmaker(bind=engine)()
    try:
        main.seed_categories(db)
        main.seed_locations(db)
    finally:
        db.close()


def test_old_install_upgrades_without_losing_rows(pg_server, monkeypatch):
    with upgrade.old_install(pg_server) as engine:
        _start_inventory_on(engine, monkeypatch)
        _start_inventory_on(engine, monkeypatch)      # a second start changes nothing and does not fail
        with engine.connect() as conn:
            items = conn.execute(text("SELECT name, quantity, notes, qr_label_generated FROM items ORDER BY id")).all()
            shop = conn.execute(text("SELECT name, checked, inventory_item_id FROM shopping_list ORDER BY id")).all()
            cats = conn.execute(text("SELECT count(*) FROM categories")).scalar()
        assert [tuple(r) for r in items] == [("Milk", 2, None, False), ("Rice", 1, "big bag", True)]
        assert [tuple(r) for r in shop] == [("Eggs", False, None), ("Milk", True, 1)]
        assert cats == len(main.CATEGORIES_SEED)
        assert upgrade.missing_columns(engine, main.Base.metadata) == []


def test_new_rows_after_upgrade_do_not_reuse_old_ids(pg_server, monkeypatch):
    with upgrade.old_install(pg_server) as engine:
        _start_inventory_on(engine, monkeypatch)
        with engine.begin() as conn:
            new_id = conn.execute(text("INSERT INTO items (name) VALUES ('Bread') RETURNING id")).scalar()
        assert new_id == 3
