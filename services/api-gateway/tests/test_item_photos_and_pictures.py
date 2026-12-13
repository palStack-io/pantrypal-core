"""Item pictures and the household's own photo through the gateway (catch-up Task 5)."""
import io

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import auth, main
from app.local_storage_service import get_local_storage_service

USER = {"id": "u1", "username": "ann", "is_admin": False, "is_demo": False}
H = {"Authorization": "Bearer t"}


class Resp:
    def __init__(self, status, data):
        self.status_code, self._d = status, data

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError("x", request=None, response=None)

    def json(self):
        return self._d


class Store:
    bucket_users = "users"

    def __init__(self):
        self.files = {}

    def _process_image(self, data, max_size=1024):
        return b"webp:" + data[:4]

    def _write_object(self, bucket, key, data):
        self.files[(bucket, key)] = data

    def get_object_bytes(self, bucket, key):
        return self.files.get((bucket, key))

    def delete_object(self, bucket_name, object_name):
        return self.files.pop((bucket_name, object_name), None) is not None


@pytest.fixture
def env(monkeypatch):
    item = {"id": 7, "image_url": None}
    calls = []

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get(self, url, **k):
            calls.append(("GET", url))
            if "/items/7" in url:
                return Resp(200, dict(item))
            if "picture-key" in url:
                return Resp(200, {"picture_key": "eggs"})
            return Resp(404, {})

        async def put(self, url, json=None, **k):
            calls.append(("PUT", url, json))
            item["image_url"] = json["image_url"]
            return Resp(200, dict(item))

        async def request(self, method, url, json=None, **k):
            calls.append((method, url, json))
            return Resp(200, {"id": 7, "picture_key": None})

    store = Store()
    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    monkeypatch.setattr(auth, "validate_session", lambda t: USER if t == "t" else None)
    monkeypatch.setattr(auth, "AUTH_MODE", "full")
    main.app.dependency_overrides[get_local_storage_service] = lambda: store
    yield TestClient(main.app), store, item, calls
    main.app.dependency_overrides.clear()


def _png():
    b = io.BytesIO()
    Image.new("RGB", (4, 4), (200, 100, 50)).save(b, format="PNG")
    return b.getvalue()


def test_upload_view_and_remove_the_household_photo(env):
    client, store, item, calls = env
    r = client.post("/api/images/item/7", files={"file": ("p.png", _png(), "image/png")}, headers=H)
    assert r.status_code == 200 and r.json()["image_url"].startswith("/api/images/item/7?v=")
    assert ("users", "household/items/7.webp") in store.files
    got = client.get("/api/images/item/7", headers=H)
    assert got.status_code == 200 and got.headers["content-type"] == "image/webp"
    assert client.delete("/api/images/item/7", headers=H).json()["image_url"] is None
    assert ("users", "household/items/7.webp") not in store.files


def test_photo_routes_need_sign_in_and_refuse_non_images(env):
    client, store, item, calls = env
    assert client.get("/api/images/item/7").status_code == 401
    r = client.post("/api/images/item/7", files={"file": ("x.txt", b"hello", "text/plain")}, headers=H)
    assert r.status_code == 400


def test_picture_key_and_wrong_picture_pass_through(env):
    client, store, item, calls = env
    assert client.get("/api/items/picture-key", params={"name": "Eggs"}, headers=H).json() == {"picture_key": "eggs"}
    r = client.post("/api/items/7/picture-report", json={"reason": "looks_off"}, headers=H)
    assert r.status_code == 200 and calls[-1][2] == {"reason": "looks_off"}
    assert client.post("/api/items/7/picture-report", json={"reason": "other"}, headers=H).status_code == 422


def test_deleting_an_item_deletes_its_photo_file(env, monkeypatch):
    client, store, item, calls = env
    client.post("/api/images/item/7", files={"file": ("p.png", _png(), "image/png")}, headers=H)
    assert ("users", "household/items/7.webp") in store.files
    import app.local_storage_service as lss

    class FakeClient2:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def delete(self, url, **k):
            return Resp(200, {"message": "Item deleted successfully", "id": 7})

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient2)
    monkeypatch.setattr(lss, "get_local_storage_service", lambda: store)
    assert client.delete("/api/items/7", headers=H).status_code == 200
    assert ("users", "household/items/7.webp") not in store.files


def test_a_failed_link_leaves_no_photo_file_behind(env, monkeypatch):
    client, store, item, calls = env

    async def refuse(self, url, json=None, **k):
        return Resp(500, {})

    import app.routes.images as images
    monkeypatch.setattr(httpx.AsyncClient, "put", refuse, raising=False)
    r = client.post("/api/images/item/7", files={"file": ("p.png", _png(), "image/png")}, headers=H)
    assert r.status_code == 500 and ("users", "household/items/7.webp") not in store.files
