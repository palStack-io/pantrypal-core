"""Private photos belong to one real account, whatever way the caller signed in.

A session reads its own account's photos. An API key reads its owner's photos, never anyone else's. A caller with
no account behind it (a key made before keys had owners, a trusted-network caller in smart mode, or AUTH_MODE=none)
gets 401 for the users bucket: there is no account to own the photo, so it never falls back to a shared folder.
"""
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import auth, local_storage_service, main, pg_api_keys
from app.database import get_db
from app.local_storage_service import get_local_storage_service
from app.models import Base, User

SESSIONS = {
    "ann-token": {"id": "ann", "username": "ann", "is_admin": False, "is_demo": False},
    "bob-token": {"id": "bob", "username": "bob", "is_admin": False, "is_demo": False},
}


@pytest.fixture
def env(monkeypatch, tmp_path):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    s = Session()
    for uid in ("ann", "bob"):
        s.add(User(id=uid, username=uid, password_hash="x", email=f"{uid}-test@example.com"))
    s.commit()
    s.close()
    monkeypatch.setattr(pg_api_keys, "SessionLocal", Session)
    monkeypatch.setattr(pg_api_keys, "hash_api_key", lambda k: "h:" + k)
    monkeypatch.setattr(pg_api_keys, "verify_api_key", lambda k, h: h == "h:" + k)
    monkeypatch.setattr(auth, "validate_session", lambda t: SESSIONS.get(t))
    monkeypatch.setattr(auth, "validate_api_key", pg_api_keys.validate_api_key)
    monkeypatch.setattr(auth, "AUTH_MODE", "full")

    monkeypatch.setenv("LOCAL_STORAGE_PATH", str(tmp_path / "storage"))
    storage = local_storage_service.LocalStorageService()
    for uid in ("ann", "bob", "default-user-001"):
        (storage.root / "users" / uid / "items").mkdir(parents=True)
        (storage.root / "users" / uid / "items" / "i1.webp").write_bytes(f"photo-{uid}".encode())

    def _db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    main.app.dependency_overrides[get_local_storage_service] = lambda: storage
    main.app.dependency_overrides[get_db] = _db
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()


def _photo(uid):
    return f"/api/images/file/users/{uid}/items/i1.webp"


def _key(user_id):
    return pg_api_keys.create_api_key(name="k", user_id=user_id)["key"]


def test_a_session_reads_its_own_photo(env):
    r = env.get(_photo("ann"), headers={"Authorization": "Bearer ann-token"})
    assert r.status_code == 200
    assert r.content == b"photo-ann"


def test_a_session_never_reads_someone_elses_photo(env):
    assert env.get(_photo("bob"), headers={"Authorization": "Bearer ann-token"}).status_code == 404
    assert env.get(_photo("default-user-001"), headers={"Authorization": "Bearer ann-token"}).status_code == 404


def test_an_api_key_reads_its_owners_photo(env):
    r = env.get(_photo("ann"), headers={"X-API-Key": _key("ann")})
    assert r.status_code == 200
    assert r.content == b"photo-ann"


def test_an_api_key_never_reads_another_accounts_photo(env):
    key = _key("ann")
    assert env.get(_photo("bob"), headers={"X-API-Key": key}).status_code == 404
    assert env.get(_photo("default-user-001"), headers={"X-API-Key": key}).status_code == 404


def test_a_key_with_no_owner_gets_no_private_photo(env):
    key = _key(None)
    assert env.get(_photo("default-user-001"), headers={"X-API-Key": key}).status_code == 401
    assert env.get(_photo("ann"), headers={"X-API-Key": key}).status_code == 401


def test_a_trusted_network_caller_gets_no_private_photo(env, monkeypatch):
    monkeypatch.setattr(auth, "AUTH_MODE", "smart")
    monkeypatch.setattr(auth, "is_trusted_request", lambda request: True)
    assert env.get(_photo("default-user-001")).status_code == 401
    assert env.get(_photo("ann")).status_code == 401


def test_an_anonymous_caller_gets_no_private_photo(env, monkeypatch):
    monkeypatch.setattr(auth, "AUTH_MODE", "none")
    assert env.get(_photo("default-user-001")).status_code == 401
    assert env.get(_photo("ann")).status_code == 401


def test_public_pictures_still_need_no_sign_in(env, monkeypatch):
    monkeypatch.setattr(auth, "AUTH_MODE", "none")
    storage = main.app.dependency_overrides[get_local_storage_service]()
    (storage.root / "recipes" / "shared").mkdir(parents=True)
    (storage.root / "recipes" / "shared" / "r1.webp").write_bytes(b"recipe")
    assert env.get("/api/images/file/recipes/shared/r1.webp").status_code == 200


def _png():
    import io

    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (2, 2), "white").save(buf, format="PNG")
    return buf.getvalue()


PNG = _png()


def _upload(client, headers):
    return client.post("/api/images/upload/custom", params={"item_id": "item1"}, headers=headers,
                       files={"file": ("x.png", PNG, "image/png")})


def test_an_api_key_upload_lands_in_its_owners_folder(env):
    key = _key("ann")
    assert _upload(env, {"X-API-Key": key}).status_code == 200
    storage = main.app.dependency_overrides[get_local_storage_service]()
    assert (storage.root / "users" / "ann" / "items" / "item1.webp").exists()
    assert not (storage.root / "users" / "default-user-001" / "items" / "item1.webp").exists()
    # The owner sees it by session, and the key sees it too.
    assert env.get("/api/images/custom/item1", headers={"Authorization": "Bearer ann-token"}).status_code == 200
    assert env.get("/api/images/custom/item1", headers={"X-API-Key": key}).status_code == 200
    assert env.get("/api/images/custom/item1", headers={"Authorization": "Bearer bob-token"}).status_code == 404
    assert env.delete("/api/images/custom/item1", headers={"X-API-Key": _key("bob")}).status_code == 404
    assert env.delete("/api/images/custom/item1", headers={"X-API-Key": key}).status_code == 200


@pytest.mark.parametrize("mode", ["none", "smart"])
def test_custom_photos_need_a_real_account(env, monkeypatch, mode):
    monkeypatch.setattr(auth, "AUTH_MODE", mode)
    monkeypatch.setattr(auth, "is_trusted_request", lambda request: True)
    assert _upload(env, {}).status_code == 401
    assert env.get("/api/images/custom/item1").status_code == 401
    assert env.delete("/api/images/custom/item1").status_code == 401
    assert _upload(env, {"X-API-Key": _key(None)}).status_code == 401
