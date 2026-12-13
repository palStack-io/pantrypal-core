"""Gateway check-in and tips routes (catch-up Task 6)."""
import httpx
import pytest
from fastapi.testclient import TestClient

from app import auth, main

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


@pytest.fixture
def fake(monkeypatch):
    calls, answers = [], {}

    class FakeClient:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def _do(self, m, url, **k):
            calls.append((m, url.split(":8001")[-1], k.get("json")))
            for (mm, frag), a in answers.items():
                if mm == m and frag in url:
                    if isinstance(a, Exception):
                        raise a
                    return a
            return Resp(200, {})

        async def get(self, url, **k):
            return await self._do("GET", url, **k)

        async def post(self, url, **k):
            return await self._do("POST", url, **k)

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    monkeypatch.setattr(auth, "validate_session", lambda t: USER if t == "t" else None)
    monkeypatch.setattr(auth, "AUTH_MODE", "full")
    return calls, answers, TestClient(main.app)


def test_the_week_is_household_totals_only(fake):
    calls, answers, client = fake
    answers[("GET", "/checkin/week")] = Resp(200, {"used": 3, "lost": 1, "base": 4, "by_person": {"u1": 3}})
    w = client.get("/api/checkin/week", headers=H).json()
    assert w["used"] == 3 and "by_person" not in w and w["people"] == [] and w["enabled"] is True


def test_an_answer_carries_the_person_and_a_use_by_refusal_comes_back(fake):
    calls, answers, client = fake
    answers[("POST", "/checkin/7")] = Resp(200, {"outcome": "used"})
    client.post("/api/checkin/7", json={"outcome": "used"}, headers=H)
    assert calls[-1][2] == {"outcome": "used", "user_id": "u1"}
    answers[("POST", "/checkin/8")] = Resp(409, {"detail": "use_by"})
    r = client.post("/api/checkin/8", json={"outcome": "kept"}, headers=H)
    assert r.status_code == 409 and r.json()["detail"] == "use_by"


def test_cooking_route_is_reached_before_the_answer_route(fake):
    calls, answers, client = fake
    answers[("POST", "/checkin/cooked/5")] = Resp(200, {"used": 1})
    assert client.post("/api/checkin/cooked/5", json={"quantity": 1}, headers=H).json() == {"used": 1}


def test_tips_fail_quietly(fake):
    calls, answers, client = fake
    answers[("GET", "/tips/mine")] = httpx.ConnectError("down")
    assert client.get("/api/tips/mine", headers=H).status_code == 503
    assert client.get("/api/tips").status_code == 401
