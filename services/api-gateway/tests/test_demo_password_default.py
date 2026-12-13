"""The sign-in page shows the same demo password the demo accounts are created with."""
import pathlib
import re

ROOT = pathlib.Path(__file__).parent.parent


def _default(path):
    m = re.search(r'os\.getenv\("DEMO_ACCOUNT_PASSWORD", "([^"]*)"\)', (ROOT / path).read_text())
    assert m, path
    return m.group(1)


def test_shown_demo_password_matches_created_one():
    assert _default("app/routes/auth.py") == _default("init_demo_data.py")
