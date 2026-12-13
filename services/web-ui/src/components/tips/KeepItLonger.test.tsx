import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';
import type { Tip } from '../../api';

const api = vi.hoisted(() => ({ getItemTips: vi.fn(), getAllTips: vi.fn(), getMyTips: vi.fn() }));
vi.mock('../../api', async (orig) => ({ ...(await orig<typeof import('../../api')>()), ...api }));

import KeepItLonger from './KeepItLonger';

const tip = (id: string, en: string, kind: Tip['kind'] = 'produce'): Tip => ({
  id, place: 'fridge', kind, title: { en, es: en }, body: { en: `${en} body`, es: `${en} cuerpo` },
  source: { name: 'U.S. FDA', url: 'https://www.fda.gov/x' },
});
const wrap = (ui: React.ReactNode) => render(
  <PreferencesProvider><ThemeProvider><MemoryRouter>{ui}</MemoryRouter></ThemeProvider></PreferencesProvider>);

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); });

describe('Keep it longer card (2026-12-08)', () => {
  it('shows each place with the longest marked, the tips and the sources', async () => {
    api.getItemTips.mockResolvedValue({
      item_id: 1, product: { id: 5, name: 'Bananas' }, storage: { pantry: [2, 5], fridge: [7, 14], freezer: [60, 90] },
      tips: [tip('bananas-fridge', 'Cold bananas')], freeze: { days: 60 }, source: 'USDA FoodKeeper',
    });
    wrap(<KeepItLonger itemId={1} />);
    expect(await screen.findByText('Keep it longer')).toBeInTheDocument();
    expect(screen.getByText('2 to 3 months').closest('li')).toHaveClass('is-best');
    expect(screen.getByText('Cold bananas.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'USDA FoodKeeper' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'U.S. FDA' })).toHaveAttribute('href', 'https://www.fda.gov/x');
  });

  it('renders nothing with no match and no tips, or when the call fails', async () => {
    api.getItemTips.mockResolvedValue({ item_id: 2, product: null, storage: null, tips: [], freeze: null, source: null });
    const { container } = wrap(<KeepItLonger itemId={2} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(container.querySelector('[data-testid="keep-it-longer"]')).toBeNull();
    api.getItemTips.mockRejectedValue(new Error('down'));
    wrap(<KeepItLonger itemId={3} />);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText('Keep it longer')).toBeNull();
  });
});

