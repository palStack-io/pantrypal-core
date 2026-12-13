"""A member an admin adds can sign in on a server with no email (catch-up Task 17, found by the stranger walk).

With email off there is no welcome email, so the admin gives a first password: either when creating the member, or
later with "Set password". A password that breaks the rule is a 400 that says why, never a 500.
"""
import uuid

import pytest

PW = "Kitchen-table-7"


@pytest.fixture(scope="module")
def client(pg_engine):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    import app.pg_auth as pg_auth
    from app.auth import require_admin
    from app.database import SessionLocal as real_session
    from app.routes import user_admin
    saved = pg_auth.SessionLocal
    pg_auth.SessionLocal = real_session          # pg_auth may hold the unit-test stub
    saved_mode = user_admin.AUTH_MODE
    user_admin.AUTH_MODE = "full"
    app = FastAPI()
    app.include_router(user_admin.router)
    app.dependency_overrides[require_admin] = lambda: {"type": "session", "id": "admin-under-test", "is_admin": True}
    yield TestClient(app)
    user_admin.AUTH_MODE = saved_mode
    pg_auth.SessionLocal = saved


def _name():
    return f"m{uuid.uuid4().hex[:10]}"


def test_a_member_created_with_a_password_signs_in_with_it(client):
    from app import pg_auth
    name = _name()
    r = client.post("/api/admin/users", json={"username": name, "email": f"{name}@example.com",
                                              "send_welcome_email": False, "password": PW})
    assert r.status_code == 200, r.text
    assert pg_auth.authenticate_user(name, PW)


def test_a_weak_first_password_is_a_400_that_says_why(client):
    from app import pg_auth
    name = _name()
    r = client.post("/api/admin/users", json={"username": name, "email": f"{name}@example.com", "password": "short"})
    assert r.status_code == 400 and "8 characters" in r.json()["detail"]
    assert pg_auth.find_user_by_username(name) is None


def test_set_password_lets_the_member_in_and_refuses_a_weak_one(client):
    from app import pg_auth
    name = _name()
    uid = client.post("/api/admin/users", json={"username": name, "email": f"{name}@example.com",
                                                "send_welcome_email": False}).json()["user"]["id"]
    weak = client.post(f"/api/admin/users/{uid}/reset-password", json={"new_password": "short"})
    assert weak.status_code == 400 and "8 characters" in weak.json()["detail"]
    assert client.post(f"/api/admin/users/{uid}/reset-password", json={"new_password": PW}).status_code == 200
    assert pg_auth.authenticate_user(name, PW)


def test_the_temporary_password_always_passes_the_rule():
    from app import pg_auth
    from app.routes.user_admin import _temporary_password
    for _ in range(2000):            # 16 letters-and-digits miss a digit about 6% of the time: 2000 draws would catch it
        pg_auth._validate_password_strength(_temporary_password())
