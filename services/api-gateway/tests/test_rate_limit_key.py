"""Sign-in rate limits count per visitor, not per nginx: every request reaches the gateway from nginx's address."""
from app import main, network_utils


def test_rate_limit_is_keyed_by_the_visitor_address():
    assert main.limiter._key_func is network_utils.get_client_ip
