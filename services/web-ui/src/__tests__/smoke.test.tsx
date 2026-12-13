import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Every endpoint the signed-out start calls has a double: the item list answers 401
// (not signed in) and /api/auth/status answers with no sign-in providers.
vi.mock('../api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../api')>();
  const unauthorised = Object.assign(new Error('401'), { response: { status: 401 } });
  return {
    ...real,
    isServerConfigured: () => true,
    getItems: vi.fn().mockRejectedValue(unauthorised),
    getCurrentUser: vi.fn().mockRejectedValue(unauthorised),
  };
});

import App from '../App';

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ auth_mode: 'full', oidc: { enabled: false }, demo_mode: false }),
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('renders the sign-in page when not signed in', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Sign In to pantryPal' })).toBeInTheDocument();
  });
});
