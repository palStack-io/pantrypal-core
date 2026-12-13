"""
One definition of "expired", "expiring soon", "fresh" and "no date".

*** THERE USED TO BE TWO, AND THEY DISAGREED IN THE UI. ***
`/items/stats` counted the buckets with its own inline query while the client
re-derived them in JavaScript from whatever page of items it happened to have.
The visible result was an Insights donut whose four slices summed to 63 of 96
items and reported 70% fresh where the truth was 80%. Counting and filtering
now come from the same boundaries, here.

Lives in its own module, not in `routes/items.py`: `app/db.py` connects at import time, so
anything importing a route is untestable without a database. The rules are pure
functions of a date and belong somewhere a test can reach.

Ported from pantrypal_premium 6d1214c: services/inventory-service/app/expiry.py.
"""
from datetime import date, timedelta

# The window "expiring soon" covers, inclusive of both ends: an item due today
# is expiring, not expired, and an item due on day 7 is still expiring.
EXPIRING_SOON_DAYS = 7

#: The buckets, in the order a freshness ramp reads. Mutually exclusive and
#: exhaustive — every item is in exactly one, which is what lets a client render
#: a breakdown without arithmetic of its own.
BUCKETS = ("expired", "expiring", "fresh", "none")


def bucket_bounds(today: date | None = None) -> tuple[date, date]:
    """(today, soon_cutoff) — the two dates every rule below is phrased against."""
    today = today or date.today()
    return today, today + timedelta(days=EXPIRING_SOON_DAYS)


def apply_expiry_filter(query, bucket: str, model, today: date | None = None):
    """Narrow a SQLAlchemy query to one bucket.

    An unrecognised bucket returns the query untouched rather than raising: a
    stale bookmark or a renamed filter should show someone their pantry, not a
    422 or a silently empty list.
    """
    today, soon_cutoff = bucket_bounds(today)
    if bucket == "expired":
        return query.filter(model.expiry_date.isnot(None), model.expiry_date < today)
    if bucket == "expiring":
        return query.filter(
            model.expiry_date.isnot(None),
            model.expiry_date >= today,
            model.expiry_date <= soon_cutoff,
        )
    if bucket == "fresh":
        return query.filter(model.expiry_date.isnot(None), model.expiry_date > soon_cutoff)
    if bucket == "none":
        return query.filter(model.expiry_date.is_(None))
    return query


def bucket_of(expiry_date: date | None, today: date | None = None) -> str:
    """Which bucket a single date falls in. The in-Python mirror of the filter."""
    today, soon_cutoff = bucket_bounds(today)
    if expiry_date is None:
        return "none"
    if expiry_date < today:
        return "expired"
    if expiry_date <= soon_cutoff:
        return "expiring"
    return "fresh"


def apply_item_order(query, sort: str | None, model):
    """The list's order. Default (no `sort`): most recently changed first, which the phone app, the Home Assistant
    route and every older client rely on. `sort=expiry`: soonest date first across the WHOLE pantry (so what has
    already gone off leads), undated items last, then id, so offset paging never skips or repeats a row when dates
    tie (the demo seed gives many rows the same date and the same timestamp). An unknown value keeps the default.

    The web used to sort each 50-item page by date in the browser, which put items going off today on page two
    whenever they had not been edited lately (design pass 2026-12-03).
    """
    if sort == "expiry":
        return query.order_by(model.expiry_date.is_(None), model.expiry_date.asc(), model.id.asc())
    return query.order_by(model.updated_date.desc(), model.id.desc())
