"""A disabled account's API keys stop working."""
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import pg_api_keys
from app.models import Base, User


@pytest.fixture
def db(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(pg_api_keys, "SessionLocal", Session)
    monkeypatch.setattr(pg_api_keys, "hash_api_key", lambda k: "h:" + k)
    monkeypatch.setattr(pg_api_keys, "verify_api_key", lambda k, h: h == "h:" + k)
    s = Session()
    s.add(User(id="ann", username="ann", password_hash="x", email="ann@example.com", is_active=True))
    s.commit()
    yield s
    s.close()


def test_disabled_owner_key_stops_working(db):
    key = pg_api_keys.create_api_key(name="ha", user_id="ann")
    assert pg_api_keys.validate_api_key(key["key"]) is not None
    db.get(User, "ann").is_active = False
    db.commit()
    assert pg_api_keys.validate_api_key(key["key"]) is None
