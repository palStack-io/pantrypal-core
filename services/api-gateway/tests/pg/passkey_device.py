"""A software passkey for tests: an ES256 authenticator that answers WebAuthn options the way a browser would.
Flags: user present + user verified (as Touch ID). Test-only."""
import hashlib
import json
import os
import struct

import cbor2
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url


class Device:
    def __init__(self, user_verified=True):
        self.key = ec.generate_private_key(ec.SECP256R1())
        self.cred_id = os.urandom(32)
        self.count = 0
        self.uv = user_verified
        self.user_handle = None

    def _flags(self, attested):
        f = 0x01 | (0x04 if self.uv else 0)
        return f | (0x40 if attested else 0)

    def create(self, options, origin):
        rp_id = options['rp']['id']
        self.user_handle = options['user']['id']
        client = json.dumps({'type': 'webauthn.create', 'challenge': options['challenge'], 'origin': origin,
                             'crossOrigin': False}).encode()
        nums = self.key.public_key().public_numbers()
        cose = cbor2.dumps({1: 2, 3: -7, -1: 1, -2: nums.x.to_bytes(32, 'big'), -3: nums.y.to_bytes(32, 'big')})
        auth = (hashlib.sha256(rp_id.encode()).digest() + bytes([self._flags(True)]) + struct.pack('>I', self.count)
                + b'\0' * 16 + struct.pack('>H', len(self.cred_id)) + self.cred_id + cose)
        att = cbor2.dumps({'fmt': 'none', 'attStmt': {}, 'authData': auth})
        rid = bytes_to_base64url(self.cred_id)
        return {'id': rid, 'rawId': rid, 'type': 'public-key',
                'response': {'clientDataJSON': bytes_to_base64url(client),
                             'attestationObject': bytes_to_base64url(att), 'transports': ['internal']}}

    def get(self, options, origin, rp_id=None):
        rp_id = rp_id or options['rpId']
        self.count += 1
        client = json.dumps({'type': 'webauthn.get', 'challenge': options['challenge'], 'origin': origin,
                             'crossOrigin': False}).encode()
        auth = hashlib.sha256(rp_id.encode()).digest() + bytes([self._flags(False)]) + struct.pack('>I', self.count)
        sig = self.key.sign(auth + hashlib.sha256(client).digest(), ec.ECDSA(hashes.SHA256()))
        rid = bytes_to_base64url(self.cred_id)
        return {'id': rid, 'rawId': rid, 'type': 'public-key',
                'response': {'clientDataJSON': bytes_to_base64url(client),
                             'authenticatorData': bytes_to_base64url(auth),
                             'signature': bytes_to_base64url(sig), 'userHandle': self.user_handle}}


_ = base64url_to_bytes  # re-exported for tests that need it
