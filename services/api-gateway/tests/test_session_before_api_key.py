"""A valid session wins over an API key sent alongside it, so a signed-in person is never treated as the key."""
import asyncio

from app import auth

SESSIONS = {"bob-token": {"id": "bob", "username": "bob", "is_admin": False}}


def _patch(monkeypatch):
    monkeypatch.setattr(auth, "validate_session", lambda t: SESSIONS.get(t))
    monkeypatch.setattr(auth, "validate_api_key", lambda k: {"id": "key-1", "name": "ha"} if k == "good-key" else None)


def test_a_valid_session_wins_over_an_api_key(monkeypatch):
    _patch(monkeypatch)
    who = asyncio.run(auth.verify_api_key_or_session("good-key", None, "Bearer bob-token"))
    assert who["type"] == "session" and who["id"] == "bob"
    who = asyncio.run(auth.verify_api_key_or_session("good-key", "bob-token", None))
    assert who["type"] == "session"


def test_a_stale_session_falls_through_to_the_key(monkeypatch):
    _patch(monkeypatch)
    who = asyncio.run(auth.verify_api_key_or_session("good-key", "expired", "Bearer expired"))
    assert who["type"] == "api_key"
