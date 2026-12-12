"""The gateway refuses to start while a secret still holds a CHANGEME placeholder."""
import pytest

from app import config_guard

GOOD = {
    "SECRET_KEY": "a" * 64,
    "ENCRYPTION_SALT": "b" * 44,
    "INTERNAL_SERVICE_TOKEN": "c" * 64,
    "ADMIN_DEFAULT_PASSWORD": "d" * 24,
    "DATABASE_URL": "postgresql://pantrypal:realpassword@postgres:5432/pantrypal",
}


def test_real_secrets_pass():
    assert config_guard.placeholder_secrets(GOOD) == []
    config_guard.refuse_placeholder_secrets(GOOD)


@pytest.mark.parametrize("name", config_guard.SECRET_VARS)
@pytest.mark.parametrize("value", ["CHANGEME_run_openssl_rand_hex_32", "changeme", "Change_Me_please"])
def test_placeholder_secret_is_refused(name, value):
    env = dict(GOOD, **{name: value})
    assert config_guard.placeholder_secrets(env) == [name]
    with pytest.raises(SystemExit) as e:
        config_guard.refuse_placeholder_secrets(env)
    assert name in str(e.value)
    assert value not in str(e.value)


def test_placeholder_database_password_is_refused():
    env = dict(GOOD, DATABASE_URL="postgresql://pantrypal:CHANGEME_DB_PASSWORD@postgres:5432/pantrypal")
    assert config_guard.placeholder_secrets(env) == ["DATABASE_URL (database password)"]
    with pytest.raises(SystemExit):
        config_guard.refuse_placeholder_secrets(env)


def test_unset_values_are_left_to_their_own_checks():
    assert config_guard.placeholder_secrets({}) == []


def test_main_runs_the_guard_at_import():
    import pathlib
    source = (pathlib.Path(__file__).parent.parent / "app" / "main.py").read_text()
    assert "refuse_placeholder_secrets()" in source
