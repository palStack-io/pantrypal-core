"""The local image file route serves only our own buckets, from inside the storage root.

Product and recipe pictures are public. The users bucket needs a signed-in caller and serves only that caller's
own folder. Any other bucket name, and any path that resolves outside its bucket, is a 404.
"""
import asyncio
import os

import pytest
from fastapi import HTTPException

from app import local_storage_service
from app.routes import images


class _User:
    def __init__(self, user_id):
        self.id = user_id


@pytest.fixture
def storage(tmp_path, monkeypatch):
    root = tmp_path / "storage"
    monkeypatch.setenv("LOCAL_STORAGE_PATH", str(root))
    svc = local_storage_service.LocalStorageService()
    (root / "products" / "products").mkdir(parents=True)
    (root / "products" / "products" / "123.webp").write_bytes(b"product")
    (root / "recipes" / "shared").mkdir(parents=True)
    (root / "recipes" / "shared" / "r1.webp").write_bytes(b"recipe")
    for uid in ("u1", "u2"):
        (root / "users" / uid / "items").mkdir(parents=True)
        (root / "users" / uid / "items" / "i1.webp").write_bytes(f"photo-{uid}".encode())
    # Files next to the storage root that must never be reachable.
    (tmp_path / "secret.txt").write_bytes(b"secret")
    (root / "users2").mkdir()
    (root / "users2" / "x.webp").write_bytes(b"sibling")
    return svc


def _signed_in_as(monkeypatch, user_id):
    async def fake_current_user(*args, **kwargs):
        if user_id is None:
            raise HTTPException(status_code=401, detail="Not authenticated")
        return _User(user_id)

    monkeypatch.setattr(images, "get_current_user", fake_current_user)


def _get(storage, bucket, path):
    return asyncio.run(images.get_local_file_image(
        request=None, bucket_name=bucket, object_path=path,
        x_api_key=None, session_token=None, authorization=None, storage=storage, db=None,
    ))


def _status(storage, bucket, path):
    try:
        _get(storage, bucket, path)
    except HTTPException as e:
        return e.status_code
    return 200


@pytest.mark.parametrize("bucket,path,body", [
    ("products", "products/123.webp", b"product"),
    ("recipes", "shared/r1.webp", b"recipe"),
])
def test_public_buckets_need_no_sign_in(storage, monkeypatch, bucket, path, body):
    _signed_in_as(monkeypatch, None)
    resp = _get(storage, bucket, path)
    assert resp.body == body
    assert resp.headers["cache-control"].startswith("public")


@pytest.mark.parametrize("bucket", ["..", ".", "users2", "secret.txt", "", "storage", "%2e%2e"])
def test_other_bucket_names_are_refused(storage, monkeypatch, bucket):
    _signed_in_as(monkeypatch, "u1")
    assert _status(storage, bucket, "x.webp") == 404
    assert _status(storage, bucket, "../secret.txt") == 404


@pytest.mark.parametrize("path", [
    "../secret.txt",
    "../../secret.txt",
    "../users/u1/items/i1.webp",
    "../users2/x.webp",
    "/etc/passwd",
    "shared/../../secret.txt",
    "",
])
def test_paths_that_leave_the_bucket_are_refused(storage, monkeypatch, path):
    _signed_in_as(monkeypatch, None)
    assert _status(storage, "recipes", path) == 404


def test_users_bucket_needs_sign_in(storage, monkeypatch):
    _signed_in_as(monkeypatch, None)
    assert _status(storage, "users", "u1/items/i1.webp") == 401


def test_users_bucket_serves_your_own_photo(storage, monkeypatch):
    _signed_in_as(monkeypatch, "u1")
    resp = _get(storage, "users", "u1/items/i1.webp")
    assert resp.body == b"photo-u1"
    assert resp.headers["cache-control"].startswith("private")


@pytest.mark.parametrize("path", [
    "u2/items/i1.webp",
    "u1/../u2/items/i1.webp",
    "u1/items/../../u2/items/i1.webp",
    "u1",
    "u1/../../secret.txt",
])
def test_users_bucket_never_serves_someone_elses_photo(storage, monkeypatch, path):
    _signed_in_as(monkeypatch, "u1")
    assert _status(storage, "users", path) == 404


def test_a_link_out_of_the_bucket_is_refused(storage, monkeypatch, tmp_path):
    _signed_in_as(monkeypatch, None)
    os.symlink(tmp_path / "secret.txt", storage.root / "recipes" / "shared" / "link.webp")
    assert _status(storage, "recipes", "shared/link.webp") == 404


def test_storage_refuses_unknown_buckets_and_escapes(storage):
    for bucket, path in [("..", "x"), ("users2", "x.webp"), ("recipes", "../users/u1/items/i1.webp"),
                         ("recipes", "/etc/passwd"), ("recipes", "a\x00b")]:
        with pytest.raises(ValueError):
            storage._path_for(bucket, path)
    assert storage.object_exists("users2", "x.webp") is False
    assert storage.delete_object("recipes", "../../secret.txt") is False


def test_custom_upload_cannot_write_outside_the_users_folder(storage):
    with pytest.raises(ValueError):
        storage.upload_custom_image(user_id="u1", item_id="../../u2/items/i1", image_data=b"")


def test_custom_upload_route_refuses_a_path_like_item_id(storage, monkeypatch):
    import io
    from starlette.datastructures import Headers, UploadFile

    png = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                        "1f15c4890000000d49444154789c63f8cfc0f00f0004850180848c8c210000000049454e44ae426082")
    upload = UploadFile(io.BytesIO(png), filename="x.png", headers=Headers({"content-type": "image/png"}))
    with pytest.raises(HTTPException) as e:
        asyncio.run(images.upload_custom_image(item_id="../../u2/items/i1", file=upload,
                                               current_user=_User("u1"), storage=storage, db=None))
    assert e.value.status_code == 400


def test_upload_and_delete_routes_need_write_scope():
    from app.auth import require_write_scope
    from app.main import app as fastapi_app

    wanted = {("POST", "/api/images/upload/custom"), ("POST", "/api/images/upload/recipe"),
              ("DELETE", "/api/images/custom/{item_id}"), ("DELETE", "/api/images/recipe/{recipe_id}")}
    found = set()
    for route in fastapi_app.routes:
        for method in getattr(route, "methods", ()) or ():
            if (method, getattr(route, "path", "")) in wanted:
                deps = {d.call for d in route.dependant.dependencies}
                assert require_write_scope in deps, (method, route.path)
                found.add((method, route.path))
    assert found == wanted
