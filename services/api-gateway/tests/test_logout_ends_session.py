"""Logout ends the session on the server in every AUTH_MODE."""
import pytest
from fastapi.testclient import TestClient

from app import main, pg_auth


@pytest.mark.parametrize("mode", ["full", "smart"])
def test_logout_ends_the_session_on_the_server(monkeypatch, mode):
    monkeypatch.setattr(main, "AUTH_MODE", mode, raising=False)
    ended = []
    monkeypatch.setattr(pg_auth, "delete_session", lambda t: ended.append(t) or True)
    r = TestClient(main.app).post("/api/auth/logout", headers={"Authorization": "Bearer tok-1"})
    assert r.status_code == 200
    assert ended == ["tok-1"]
