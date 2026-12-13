import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ThemeProvider } from '../context/ThemeContext';
import { PreferencesProvider } from '../preferences/PreferencesContext';
import type { User } from '../types';

const api = vi.hoisted(() => ({
  getItemStats: vi.fn(), getLocations: vi.fn(), getCategories: vi.fn(),
}));
vi.mock('../api', async (orig) => ({ ...(await orig<typeof import('../api')>()), ...api }));

import { Sidebar } from './Sidebar';

const stats = {
  total: 96, expiring_soon: 12, expired: 5, fresh: 0, no_date: 0, total_quantity: 0, manually_added: 0,
  locations: [{ name: 'Pantry', count: 49 }, { name: 'Freezer', count: 8 }],
  categories: [{ name: 'Dairy', count: 7 }],
};
const user = { id: 'u1', email: 'p@example.com', full_name: 'Priya Patel' } as User;

const nav = (props: Partial<Parameters<typeof Sidebar>[0]> = {}) => {
  const onNavigate = vi.fn(); const onFilterChange = vi.fn();
  render(
    <PreferencesProvider><ThemeProvider>
      <Sidebar isOpen currentPath="/inventory" onNavigate={onNavigate} onFilterChange={onFilterChange} currentUser={user}
        onSettingsClick={() => {}} onToggleDark={() => {}} onLogout={() => {}} {...props} />
    </ThemeProvider></PreferencesProvider>,
  );
  return { onNavigate, onFilterChange };
};

beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset());
  api.getItemStats.mockResolvedValue(stats);
  api.getLocations.mockResolvedValue([]);
  api.getCategories.mockResolvedValue([]);
});

describe('Sidebar', () => {
  it('leads with what to use first', async () => {
    const { onNavigate, onFilterChange } = nav();
    expect(await screen.findByText('Use these first')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Expired, 5 items' }));
    expect(onNavigate).toHaveBeenCalledWith('/inventory');
    expect(onFilterChange).toHaveBeenCalledWith({ filter: 'expired', location: null, category: null });
    expect(screen.getByRole('button', { name: 'Expiring soon, 12 items' })).toBeInTheDocument();
  });

  it('has no attention card when nothing needs using up', async () => {
    api.getItemStats.mockResolvedValue({ ...stats, expiring_soon: 0, expired: 0 });
    nav();
    await screen.findByRole('link', { name: 'All items, 96 items' });
    expect(screen.queryByText('Use these first')).toBeNull();
  });

  it('keeps Recipes selected on a recipe page', async () => {
    nav({ currentPath: '/recipes/e79eb050' });
    expect(await screen.findByRole('link', { name: 'Recipes' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'All items, 96 items' })).not.toHaveAttribute('aria-current');
  });

  it('folds locations and categories under Browse until opened', async () => {
    nav();
    const locations = await screen.findByRole('button', { name: /Locations/ });
    expect(locations).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: /Freezer/ })).toBeNull();
    fireEvent.click(locations);
    expect(screen.getByRole('button', { name: 'Freezer, 8 items' })).toBeInTheDocument();
  });

  it('opens the group whose filter is in use', async () => {
    nav({ currentFilters: { location: 'Pantry' } });
    expect(await screen.findByRole('button', { name: 'Pantry, 49 items' })).toHaveAttribute('aria-pressed', 'true');
  });
  it('marks Settings as the current page on /settings (Settings sits inside the shell)', async () => {
    nav({ currentPath: '/settings' });
    expect(await screen.findByRole('button', { name: 'Settings' })).toHaveAttribute('aria-current', 'page');
  });

  it('has no pantry switcher and no plan or upgrade row (Core has one household and no plans)', async () => {
    nav();
    await screen.findByText('Use these first');
    expect(screen.queryByText(/^(free|personal|family|professional) plan$/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /pantry|household|upgrade/i })).toBeNull();
  });

  it('renders with no signed-in user (account details failed to load)', async () => {
    nav({ currentUser: null });
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeInTheDocument();
  });

  it('links only to pages Core serves (no Make food last until its page exists)', async () => {
    nav();
    await screen.findByText('Use these first');
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).not.toContain('/make-food-last');
  });
});
