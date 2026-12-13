import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ThemeProvider } from '../context/ThemeContext';
import { PreferencesProvider } from '../preferences/PreferencesContext';

const api = vi.hoisted(() => ({ getItemStats: vi.fn() }));
vi.mock('../api', async (orig) => ({ ...(await orig<typeof import('../api')>()), ...api }));

import { InsightsPage } from './InsightsPage';

const stats = {
  total: 96, expiring_soon: 12, expired: 5, fresh: 70, no_date: 9, total_quantity: 248, manually_added: 60,
  locations: [{ name: 'Pantry', count: 49 }], categories: [{ name: 'Dairy', count: 7 }],
};
const show = (onShowExpiring = vi.fn()) => {
  render(<MemoryRouter><PreferencesProvider><ThemeProvider><InsightsPage onShowExpiring={onShowExpiring} /></ThemeProvider></PreferencesProvider></MemoryRouter>);
  return onShowExpiring;
};

beforeEach(() => { api.getItemStats.mockReset(); api.getItemStats.mockResolvedValue(stats); });

describe('InsightsPage (design pass 2026-12-03)', () => {
  it('the four slices sum to the total', async () => {
    show();
    const donut = await screen.findByRole('img', { name: /of 96$/ });
    const n = (donut.getAttribute('aria-label') ?? '').match(/\d+/g)!.map(Number);
    expect(n.slice(0, 4).reduce((a, b) => a + b, 0)).toBe(n[4]);
  });
  it('Insights with an empty pantry shows its empty state', async () => {
    api.getItemStats.mockResolvedValue({ total: 0, expiring_soon: 0, expired: 0, fresh: 0, no_date: 0, total_quantity: 0, manually_added: 0, locations: [], categories: [] });
    show();
    expect(await screen.findByText('Nothing to show yet')).toBeInTheDocument();
    expect(screen.queryByTestId('insights-hero-link')).toBeNull();
    expect(screen.getByRole('link', { name: 'Go to your pantry' })).toHaveAttribute('href', '/inventory');
  });
  it('a failed load says so and can try again, instead of looking empty', async () => {
    api.getItemStats.mockRejectedValueOnce(new Error('down'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('insights-hero-link')).toBeInTheDocument();
  });
  it('nothing due this week: the number is not a control', async () => {
    api.getItemStats.mockResolvedValue({ ...stats, expiring_soon: 0, fresh: 82 });
    show();
    await screen.findByText(/tracked in total/);
    expect(screen.queryByTestId('insights-hero-link')).toBeNull();
  });

  it('the expiring number opens the pantry filtered to expiring', async () => {
    const onShow = show();
    const link = await screen.findByTestId('insights-hero-link');
    fireEvent.click(link);
    expect(onShow).toHaveBeenCalledTimes(1);
  });
  it('shows how items got here as one line and no quantity sums', async () => {
    show();
    expect(await screen.findByText('60 typed in, 36 scanned')).toBeInTheDocument();
    expect(screen.queryByText(/Total quantity/)).toBeNull();
    expect(screen.queryByText(/qty/)).toBeNull();
    expect(screen.getByText('49 items')).toBeInTheDocument();
  });
});
