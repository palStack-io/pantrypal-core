import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ThemeProvider } from './context/ThemeContext';
import { PreferencesProvider } from './preferences/PreferencesContext';
import { ToastProvider } from './components/Toast';
import LandingPage from './LandingPage';

// Found by the stranger walk (catch-up Task 17): with registration off (the default), the sign-in page still offered
// "Sign up", and the server refused only after the whole form was filled in.
const status = (allow: boolean) => vi.fn(async () => new Response(
  JSON.stringify({ demo_mode: false, allow_registration: allow }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

const page = () => render(
  <PreferencesProvider><ThemeProvider><ToastProvider><LandingPage onLoginSuccess={() => {}} /></ToastProvider></ThemeProvider></PreferencesProvider>,
);

describe('Sign-in page and open registration', () => {
  beforeEach(() => { vi.unstubAllGlobals(); });

  it('offers no Sign up when the server takes no new accounts, and says who to ask', async () => {
    vi.stubGlobal('fetch', status(false));
    page();
    expect(await screen.findByText('No account yet? Ask whoever runs this pantryPal to add you.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^sign up$/i })).toBeNull();
  });

  it('offers Sign up when registration is open', async () => {
    vi.stubGlobal('fetch', status(true));
    page();
    expect(await screen.findByRole('button', { name: /^sign up$/i })).toBeInTheDocument();
    expect(screen.queryByText(/Ask whoever runs this pantryPal/)).toBeNull();
  });
});
