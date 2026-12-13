import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Signed in: the item list and the user load; every other call the shell makes answers empty.
vi.mock('../api', async (importOriginal) => {
  const real = await importOriginal<typeof import('../api')>();
  const user = { id: 'u1', email: 'ann@example.com', username: 'ann', full_name: 'Ann Example', is_admin: true };
  return {
    ...real,
    isServerConfigured: () => true,
    getItems: vi.fn().mockResolvedValue([]),
    getCurrentUser: vi.fn().mockResolvedValue(user),
    getItemStats: vi.fn().mockResolvedValue({ total: 0, expiring_soon: 0, expired: 0, fresh: 0, no_date: 0, total_quantity: 0, locations: [], categories: [] }),
    getLocations: vi.fn().mockResolvedValue([]),
    getCategories: vi.fn().mockResolvedValue([]),
  };
});

import App from '../App';

describe('the app shell', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('pantrypal_tour_done', 'true');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
  });
  afterEach(() => { vi.unstubAllGlobals(); window.history.pushState({}, '', '/'); });

  it('shows Not Found for a path the app does not serve, not the inventory', async () => {
    window.history.pushState({}, '', '/no-such-page');
    render(<App />);
    expect(await screen.findByRole('heading', { name: "We can't find that page" })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it('opens Settings inside the shell, with the side nav still there', async () => {
    window.history.pushState({}, '', '/settings');
    render(<App />);
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('inventory', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('pantrypal_tour_done', 'true');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
  });
  afterEach(() => { vi.unstubAllGlobals(); window.history.pushState({}, '', '/'); });

  it('has an Add item button once the list has loaded (the floating button; the side nav has none)', async () => {
    render(<App />);
    expect(await screen.findByRole('button', { name: /^add item$/i })).toBeInTheDocument();
  });
});

describe('an empty pantry', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('pantrypal_tour_done', 'true');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }));
  });
  afterEach(() => { vi.unstubAllGlobals(); window.history.pushState({}, '', '/'); });

  it('renders the inventory with no items and no error', async () => {
    render(<App />);
    expect(await screen.findByRole('button', { name: /^add item$/i })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
