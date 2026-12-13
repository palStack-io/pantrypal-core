import {
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  startAuthentication,
  startRegistration,
  WebAuthnAbortService,
} from '@simplewebauthn/browser';
import { createApiInstance } from '../api';

// Passkeys: sign in with Touch ID, Face ID, a phone or a security key (catch-up Task 14; ported from
// pantrypal_premium 6d1214c). Server: /api/auth/passkey/status|options|verify, /api/passkeys/*.

type AuthOptions = Parameters<typeof startAuthentication>[0]['optionsJSON'];
type RegOptions = Parameters<typeof startRegistration>[0]['optionsJSON'];

export interface Passkey { id: number; name: string; created_at: string | null; last_used_at: string | null; synced: boolean }
export interface PasskeyList { passkeys: Passkey[]; needs: 'password' | 'recent_sign_in' }

/** Browsers offer passkeys only on https (and http://localhost). */
export const secureContext = (): boolean => typeof window !== 'undefined' && window.isSecureContext === true;

export const passkeysSupported = (): boolean => {
  try { return secureContext() && browserSupportsWebAuthn(); } catch { return false; }
};

/** Why passkeys are not offered here, in words for the page; null when they are. */
export function passkeysUnavailableReason(serverOn: boolean | null): string | null {
  if (serverOn === false) return 'Passkeys are not set up on this server. An admin can turn them on (WEBAUTHN_RP_ID).';
  if (!secureContext()) return 'Passkeys need a secure (https) address. Open pantryPal over https to use them.';
  try { if (!browserSupportsWebAuthn()) return "This browser doesn't support passkeys."; } catch { return "This browser doesn't support passkeys."; }
  return null;
}

/** Whether this server offers passkeys (GET /api/auth/passkey/status). False when it cannot say. */
export async function passkeysOnServer(): Promise<boolean> {
  try {
    const r = await fetch('/api/auth/passkey/status', { credentials: 'include' });
    return r.ok && (await r.json()).enabled === true;
  } catch { return false; }
}

export const autofillSupported = async (): Promise<boolean> => {
  try { return await browserSupportsWebAuthnAutofill(); } catch { return false; }
};

/** A closed or cancelled passkey prompt is not an error worth showing. */
export const cancelled = (err: unknown): boolean => {
  const e = err as { name?: string; code?: string } | null;
  return e?.name === 'NotAllowedError' || e?.name === 'AbortError' || e?.code === 'ERROR_CEREMONY_ABORTED';
};

export const stopPasskeyPrompt = (): void => {
  try { WebAuthnAbortService.cancelCeremony(); } catch { /* none running */ }
};

/** True when a sign-in Response is the options call failing: nobody has picked a passkey yet. */
export const failedBeforePrompt = (r: Response): boolean => r.url.endsWith('/api/auth/passkey/options');

/** Sign in with a passkey. Resolves to the raw Response of the verify call (the caller reads it like /login). */
export async function signInWithPasskey(autofill = false): Promise<Response> {
  const start = await fetch('/api/auth/passkey/options', { method: 'POST', credentials: 'include' });
  if (!start.ok) return start;
  const { challenge_id, options } = (await start.json()) as { challenge_id: string; options: AuthOptions };
  const credential = await startAuthentication({ optionsJSON: options, useBrowserAutofill: autofill });
  return fetch('/api/auth/passkey/verify', {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ challenge_id, credential }),
  });
}

/** A short default name from the browser, e.g. "Mac, Safari". The person can rename it. */
export function deviceName(ua: string = navigator.userAgent): string {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'This device'; // i18n-ignore: default device name the person can rename
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari' : '';
  return browser ? `${os}, ${browser}` : os;
}

export const listPasskeys = async (): Promise<PasskeyList> => (await createApiInstance().get<PasskeyList>('/api/passkeys')).data;
export const renamePasskey = async (id: number, name: string): Promise<Passkey> =>
  (await createApiInstance().put<Passkey>(`/api/passkeys/${id}`, { name })).data;
export const removePasskey = async (id: number): Promise<void> => { await createApiInstance().delete(`/api/passkeys/${id}`); };

/** Add a passkey: the password (or, for an account that signs in with Google or SSO, a recent sign-in) is checked on the options call. */
export async function addPasskey(password: string | null, name: string): Promise<Passkey> {
  const api = createApiInstance();
  const { challenge_id, options } = (await api.post<{ challenge_id: string; options: RegOptions }>(
    '/api/passkeys/register/options', password ? { password } : {})).data;
  const credential = await startRegistration({ optionsJSON: options });
  return (await api.post<Passkey>('/api/passkeys/register/verify', { challenge_id, credential, name })).data;
}
