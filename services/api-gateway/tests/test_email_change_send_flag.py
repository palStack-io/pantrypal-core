"""After an email change, the answer says whether the confirmation email really went out.

When email is set up and sending fails, the change is kept (the address is saved, unverified) and the answer says
email_verification_sent: false, so the app can tell the person no link is on its way.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import auth, main, pg_auth
from app.routes import users as users_routes
from app.models import Base, User


@pytest.fixture
def client(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(pg_auth, "SessionLocal", Session)
    s = Session()
    s.add(User(id="u1", username="ann", password_hash="x", email="ann@example.com", email_verified=True))
    s.commit()
    s.close()
    monkeypatch.setattr(auth, "AUTH_MODE", "full")
    monkeypatch.setattr(auth, "validate_session",
                        lambda t: {"id": "u1", "username": "ann", "is_admin": False, "is_demo": False}
                        if t == "ann-token" else None)
    monkeypatch.setattr(users_routes, "is_email_configured", lambda: True)
    return TestClient(main.app)


def _change(client):
    return client.patch("/api/users/me", json={"email": "ann.new@example.com"},
                        headers={"Authorization": "Bearer ann-token"})


def test_a_sent_confirmation_is_reported(client, monkeypatch):
    sent = []
    monkeypatch.setattr(users_routes, "send_verification_email", lambda *a, **k: sent.append(a))
    r = _change(client)
    assert r.status_code == 200, r.text
    assert r.json()["email_verification_sent"] is True
    assert len(sent) == 1


def test_a_failed_send_is_reported_as_not_sent(client, monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("smtp down")

    monkeypatch.setattr(users_routes, "send_verification_email", boom)
    r = _change(client)
    assert r.status_code == 200, r.text
    assert r.json()["email_verification_sent"] is False
    assert "could not be sent" in r.json()["message"]
    assert pg_auth.get_user_by_id("u1")["email"] == "ann.new@example.com"
