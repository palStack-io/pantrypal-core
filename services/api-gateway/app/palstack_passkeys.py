"""palstack-passkey-kit 0.1.0 (2026-11-21): the WebAuthn (passkey) calls every pal shares.

COPIED into each backend; never edit a copy, fix the kit and copy again. Spec: monorepo
docs/superpowers/specs/2026-11-21-pals-passkeys-design.md (adminPal's original: 2026-11-21-adminpal-passkeys-design.md).

Plain values in and out (bytes, str, dict). No framework and no database: each pal stores the challenge (single use,
CHALLENGE_SECONDS) and the passkey rows itself. Rules: user verification required (fingerprint, face or device PIN),
discoverable credentials required (sign-in without an email). Every failure raises PasskeyError with a message that is
safe to show; the library's own error is never shown or logged with its text."""
import hashlib
import hmac
import json
from dataclasses import dataclass

from webauthn import (generate_authentication_options, generate_registration_options, options_to_json,
                      verify_authentication_response, verify_registration_response)
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url
from webauthn.helpers.structs import (AuthenticatorSelectionCriteria, PublicKeyCredentialDescriptor,
                                      ResidentKeyRequirement, UserVerificationRequirement)

__version__ = '0.1.0'
CHALLENGE_SECONDS = 120
SIGNIN_FAILED = 'That passkey did not work.'
ADD_FAILED = 'That passkey could not be added. Try again.'
EXPIRED = 'That passkey request expired. Try again.'


class PasskeyError(Exception):
    """Anything that makes a passkey not work. The message is safe to show."""


@dataclass(frozen=True)
class Settings:
    rp_id: str            # the pal's host, e.g. propertypal.palstack.io
    origins: tuple        # allowed origins, e.g. ('https://propertypal.palstack.io',)
    rp_name: str          # shown by the passkey prompt, e.g. propertyPal
    secret: bytes         # the pal's server secret; derives the user handle

    @classmethod
    def from_values(cls, rp_id, origins, rp_name, secret):
        if isinstance(origins, str):
            origins = origins.split(',')
        clean = tuple(o.strip().rstrip('/') for o in (origins or ()) if o and o.strip())
        if not (rp_id or '').strip() or not clean or not secret:
            raise ValueError('passkeys need rp_id, origins and a secret')
        return cls((rp_id or '').strip(), clean, rp_name or 'palStack',
                   secret.encode() if isinstance(secret, str) else secret)


def user_handle(settings, user_id, product):
    """The WebAuthn user handle: derived on the server (never taken from the browser), stable, not the id itself."""
    mac = hmac.new(settings.secret, f'{product}-passkey:{user_id}'.encode(), hashlib.sha256)
    return bytes_to_base64url(mac.digest())


def clean_name(name):
    name = ' '.join(str(name or '').split())[:80]
    return name or 'Passkey'


def credential_id_of(credential):
    """The id the browser sent, or None. Use it to find the stored passkey before verify_signin."""
    cid = credential.get('id') if isinstance(credential, dict) else None
    return cid if isinstance(cid, str) and 0 < len(cid) <= 1400 else None


# ── Sign-in ────────────────────────────────────────────────────────────────────

def signin_options(settings):
    """Returns (challenge_b64, options_json_dict). Store the challenge (single use) and send the options."""
    opts = generate_authentication_options(rp_id=settings.rp_id, timeout=CHALLENGE_SECONDS * 1000,
                                           user_verification=UserVerificationRequirement.REQUIRED)
    return bytes_to_base64url(opts.challenge), json.loads(options_to_json(opts))


def verify_signin(settings, credential, challenge_b64, public_key, sign_count, stored_handle):
    """Check a sign-in against the stored passkey. Returns (new_sign_count, backed_up)."""
    handle = ((credential.get('response') or {}).get('userHandle')) if isinstance(credential, dict) else None
    if handle and handle != stored_handle:
        raise PasskeyError(SIGNIN_FAILED)
    try:
        result = verify_authentication_response(
            credential=credential, expected_challenge=base64url_to_bytes(challenge_b64),
            expected_rp_id=settings.rp_id, expected_origin=list(settings.origins),
            credential_public_key=bytes(public_key), credential_current_sign_count=int(sign_count or 0),
            require_user_verification=True)
    except Exception:  # the library raises several types; none is shown to the person
        raise PasskeyError(SIGNIN_FAILED) from None
    return result.new_sign_count, bool(getattr(result, 'credential_backed_up', False))


# ── Adding a passkey ───────────────────────────────────────────────────────────

def register_options(settings, handle, user_name, existing_credential_ids=()):
    """Returns (challenge_b64, options_json_dict). `handle` comes from user_handle()."""
    opts = generate_registration_options(
        rp_id=settings.rp_id, rp_name=settings.rp_name, user_id=base64url_to_bytes(handle),
        user_name=user_name, user_display_name=user_name, timeout=CHALLENGE_SECONDS * 1000,
        exclude_credentials=[PublicKeyCredentialDescriptor(id=base64url_to_bytes(c)) for c in existing_credential_ids],
        authenticator_selection=AuthenticatorSelectionCriteria(
            resident_key=ResidentKeyRequirement.REQUIRED, user_verification=UserVerificationRequirement.REQUIRED))
    return bytes_to_base64url(opts.challenge), json.loads(options_to_json(opts))


def verify_register(settings, credential, challenge_b64):
    """Returns a dict to store: credential_id, public_key (bytes), sign_count, backed_up, transports (str or None)."""
    try:
        result = verify_registration_response(credential=credential,
                                              expected_challenge=base64url_to_bytes(challenge_b64),
                                              expected_rp_id=settings.rp_id, expected_origin=list(settings.origins),
                                              require_user_verification=True)
    except Exception:
        raise PasskeyError(ADD_FAILED) from None
    transports = (credential.get('response') or {}).get('transports') if isinstance(credential, dict) else None
    joined = ','.join(t for t in (transports or []) if isinstance(t, str))[:200]
    return {'credential_id': bytes_to_base64url(result.credential_id),
            'public_key': bytes(result.credential_public_key), 'sign_count': result.sign_count,
            'backed_up': bool(result.credential_backed_up), 'transports': joined or None}
