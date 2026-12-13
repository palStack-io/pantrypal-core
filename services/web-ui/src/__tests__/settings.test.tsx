import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../api')>();
  return {
    ...real,
    getLocations: vi.fn().mockResolvedValue([]),
    getCategories: vi.fn().mockResolvedValue([]),
    getRecipeIntegration: vi.fn().mockResolvedValue({ configured: false }),
  };
});

import SettingsPage from '../SettingsPage';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../components/Toast';
import { DialogProvider } from '../components/DialogProvider';
import type { User } from '../types';

const admin = { id: 'u1', email: 'ann@example.com', username: 'ann', full_name: 'Ann Example', is_admin: true } as User;

function open(props: Partial<Parameters<typeof SettingsPage>[0]> = {}) {
  render(<ThemeProvider><ToastProvider><DialogProvider>
    <SettingsPage currentUser={admin} {...props} />
  </DialogProvider></ToastProvider></ThemeProvider>);
}

describe('Settings (Core)', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ users: [], total: 0 }) }));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('has no plan, AI usage, language, members or report-a-problem tab', () => {
    open();
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    for (const hosted of [/\bplan\b/i, /billing/i, /AI usage/i, /language/i, /members/i, /report/i, /cooking/i]) {
      expect(tabs.some((t) => hosted.test(t ?? ''))).toBe(false);
    }
    for (const core of ['Recipe integrations', 'Connection', 'Accessibility', 'User management', 'Meal planning']) {
      expect(tabs).toContain(core);
    }
  });

  it('opens on the tab named in the address (?tab=users)', () => {
    open({ initialTab: 'users' });
    expect(screen.getByRole('tab', { name: 'User management' })).toHaveAttribute('aria-selected', 'true');
  });

  it('renders with no signed-in user', () => {
    open({ currentUser: null });
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeInTheDocument();
  });

  it('About links the source code of this server (AGPL-3.0 section 13) and names no hosted support address', () => {
    open({ initialTab: 'about' });
    expect(screen.getByRole('link', { name: 'Get the source code' })).toHaveAttribute('href', 'https://github.com/palStack-io/pantrypal-core');
    expect(screen.queryByText(/support@palstack\.io/)).toBeNull();
  });
});
