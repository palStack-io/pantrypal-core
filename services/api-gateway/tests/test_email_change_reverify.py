"""Changing your email address makes it unverified again, and sign-in from an identity provider joins an existing
account by email only when both the provider and the account's owner have confirmed that address."""
from datetime import datetime

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import oidc, pg_auth
from app.models import Base, EmailVerificationToken, User


@pytest.fixture
def db(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    monkeypatch.setattr(pg_auth, "SessionLocal", Session)
    s = Session()
    for uid, name, email in [("u1", "ann", "ann@example.com"), ("u2", "bob", "bob@example.com")]:
        s.add(User(id=uid, username=name, password_hash="x", email=email, email_verified=True))
    s.commit()
    yield s
    s.close()


def _user(db, uid):
    db.expire_all()
    return db.get(User, uid)


def test_new_email_is_not_verified(db):
    pg_auth.update_user_profile("u1", email="ann.new@example.com")
    user = _user(db, "u1")
    assert user.email == "ann.new@example.com"
    assert user.email_verified is False


def test_same_email_keeps_verified(db):
    pg_auth.update_user_profile("u1", email="ann@example.com", full_name="Ann")
    assert _user(db, "u1").email_verified is True
    pg_auth.update_user_profile("u1", email="Ann@Example.com")
    assert _user(db, "u1").email_verified is True


def test_other_fields_keep_verified(db):
    pg_auth.update_user_profile("u1", full_name="Ann A", timezone="Europe/London")
    assert _user(db, "u1").email_verified is True


def test_email_taken_in_any_case_is_refused(db):
    with pytest.raises(ValueError):
        pg_auth.update_user_profile("u1", email="BOB@example.com")
    assert _user(db, "u1").email == "ann@example.com"


def test_links_sent_before_the_change_stop_working(db):
    token = pg_auth.create_email_verification_token("u1")
    pg_auth.update_user_profile("u1", email="ann.new@example.com")
    assert pg_auth.verify_email_token(token) is False
    assert _user(db, "u1").email_verified is False
    fresh = pg_auth.create_email_verification_token("u1")
    assert pg_auth.verify_email_token(fresh) is True
    assert _user(db, "u1").email_verified is True


@pytest.mark.parametrize("provider_verified,account_verified,linked", [
    (True, True, True),
    ("true", True, True),
    (True, False, False),
    (False, True, False),
    ("false", True, False),
    (None, True, False),
])
def test_auto_link_needs_both_sides_verified(provider_verified, account_verified, linked):
    account = {"id": "u1", "email_verified": account_verified}
    assert pg_auth.can_auto_link(account, provider_verified) is linked
    assert pg_auth.can_auto_link(None, True) is False


def test_provider_string_false_is_not_verified():
    assert oidc.extract_user_info({"sub": "s", "email": "a@x", "email_verified": "false"})["email_verified"] is False
    assert oidc.extract_user_info({"sub": "s", "email": "a@x", "email_verified": "true"})["email_verified"] is True


def test_new_sso_account_is_verified_only_if_the_provider_said_so(db):
    a = pg_auth.create_user_from_oidc("carl", "carl@example.com", email_verified=False)
    b = pg_auth.create_user_from_oidc("dina", "dina@example.com", email_verified=True)
    assert a["email_verified"] is False and _user(db, a["id"]).email_verified is False
    assert b["email_verified"] is True
