"""GET /items filters by category and expiry bucket and sorts by date, across the whole pantry (not a page).

The ported top bar asks for the expired and expiring items soonest first; the side nav's category rows filter by
category. An unknown bucket or sort keeps the plain list rather than answering 422.
"""
from datetime import date, timedelta

from tests.test_characterise_routes import _item


def _names(r):
    body = r.json()
    rows = body["items"] if isinstance(body, dict) else body
    return [row["name"] for row in rows]


def test_category_filter(client):
    _item(client, name="Milk", category="Dairy")
    _item(client, name="Rice", category="Grains")
    assert _names(client.get("/items", params={"category": "Dairy"})) == ["Milk"]


def test_expiry_buckets_and_date_order(client):
    today = date.today()
    _item(client, name="Gone", expiry_date=str(today - timedelta(days=2)))
    _item(client, name="Today", expiry_date=str(today))
    _item(client, name="Soon", expiry_date=str(today + timedelta(days=3)))
    _item(client, name="Later", expiry_date=str(today + timedelta(days=30)))
    _item(client, name="Undated")
    assert _names(client.get("/items", params={"expiry": "expired"})) == ["Gone"]
    assert _names(client.get("/items", params={"expiry": "expiring", "sort": "expiry"})) == ["Today", "Soon"]
    assert _names(client.get("/items", params={"expiry": "fresh"})) == ["Later"]
    assert _names(client.get("/items", params={"expiry": "none"})) == ["Undated"]
    assert _names(client.get("/items", params={"sort": "expiry"})) == ["Gone", "Today", "Soon", "Later", "Undated"]


def test_unknown_bucket_or_sort_keeps_the_list(client):
    _item(client, name="Milk")
    assert client.get("/items", params={"expiry": "stale", "sort": "price"}).status_code == 200
    assert _names(client.get("/items", params={"expiry": "stale"})) == ["Milk"]


def test_items_carry_picture_key_null_until_pictures_arrive(client):
    _item(client, name="Milk")
    row = client.get("/items").json()[0]
    assert "picture_key" in row and row["picture_key"] is None
