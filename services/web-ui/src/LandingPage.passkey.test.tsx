import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ThemeProvider } from './context/ThemeContext';
import { PreferencesProvider } from './preferences/PreferencesContext';
import { ToastProvider } from './components/Toast';

// Ported from pantrypal_premium 6d1214c: the sign-in page starts the browser's passkey autofill by itself on load,
// and a failed background attempt must not say "That passkey didn't work" when nobody tried one.
vi.mock('./utils/passkeys', () => ({
  autofillSupported: vi.fn(async () => true),
  passkeysSupported: () => true,
  passkeysOnServer: vi.fn(async () => true),
  passkeysUnavailableReason: () => null,
  signInWithPasskey: vi.fn(async () => { throw Object.assign(new Error('bad domain'), { name: 'SecurityError' }); }),
  stopPasskeyPrompt: () => {},
  failedBeforePrompt: (r: Response) => r.url.endsWith('/api/auth/passkey/options'),
  cancelled: (e: { name?: string }) => e?.name === 'NotAllowedError' || e?.name === 'AbortError',
}));
import { signInWithPasskey } from './utils/passkeys';
import LandingPage from './LandingPage';

const MSG = /That passkey didn.t work/;

describe('LandingPage passkeys', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Not demo mode, no OIDC: the plain sign-in form.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ demo_mode: false }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
  });

  const page = () => render(
    <PreferencesProvider><ThemeProvider><ToastProvider><LandingPage onLoginSuccess={() => {}} /></ToastProvider></ThemeProvider></PreferencesProvider>,
  );

  it('a failed background autofill shows nothing', async () => {
    page();
    await waitFor(() => expect(signInWithPasskey).toHaveBeenCalledWith(true));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText(MSG)).toBeNull();
  });

  it('a passkey sign-in the person started still says when it fails', async () => {
    page();
    await waitFor(() => expect(signInWithPasskey).toHaveBeenCalledWith(true));
    const button = await screen.findByRole('button', { name: /Sign in with a passkey/ });
    fireEvent.click(button);
    expect(await screen.findByText(MSG)).toBeTruthy();
  });

  const refused = (url: string) => {
    const r = new Response(JSON.stringify({ detail: 'Sign-in failed' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    Object.defineProperty(r, 'url', { value: url });
    return r;
  };

  it('a passkey picked from the autofill list and refused says so', async () => {
    vi.mocked(signInWithPasskey).mockResolvedValueOnce(refused('http://x/api/auth/passkey/verify'));
    page();
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in failed');
  });

  it('autofill failing before anyone picks a passkey stays quiet', async () => {
    vi.mocked(signInWithPasskey).mockResolvedValueOnce(refused('http://x/api/auth/passkey/options'));
    page();
    await waitFor(() => expect(signInWithPasskey).toHaveBeenCalledWith(true));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
