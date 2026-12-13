import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '../context/ThemeContext';
import { PreferencesProvider } from '../preferences/PreferencesContext';
import type { Tip } from '../api';

const api = vi.hoisted(() => ({ getItemTips: vi.fn(), getAllTips: vi.fn(), getMyTips: vi.fn() }));
vi.mock('../api', async (orig) => ({ ...(await orig<typeof import('../api')>()), ...api }));

import { MakeFoodLastPage } from './MakeFoodLastPage';

const tip = (id: string, en: string, kind: Tip['kind'] = 'produce'): Tip => ({
  id, place: 'fridge', kind, title: { en, es: en }, body: { en: `${en} body`, es: `${en} cuerpo` },
  source: { name: 'U.S. FDA', url: 'https://www.fda.gov/x' },
});
const wrap = (ui: React.ReactNode) => render(
  <PreferencesProvider><ThemeProvider><MemoryRouter>{ui}</MemoryRouter></ThemeProvider></PreferencesProvider>);

beforeEach(() => { Object.values(api).forEach((f) => f.mockReset()); });

describe('Make food last page (2026-12-08)', () => {
  it('lists every tip, narrows by kind and by search, and says when nothing matches', async () => {
    api.getAllTips.mockResolvedValue([tip('a', 'Basil in water'), tip('b', 'Cool leftovers fast', 'leftovers')]);
    api.getMyTips.mockResolvedValue([{ item_id: 9, name: 'Cheese', expiry_date: '2026-12-10', quick: { kind: 'freeze', days: 60 } }]);
    wrap(<MakeFoodLastPage />);
    expect(await screen.findAllByTestId('tip')).toHaveLength(2);
    expect(screen.getByText('Freezing keeps it about 2 months more.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Leftovers' }));
    expect(screen.getAllByTestId('tip')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'BASIL' } });
    expect(screen.getAllByTestId('tip')).toHaveLength(1);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(screen.getByText(/No tips match/)).toBeInTheDocument();
  });

  it('offers a retry when the tips do not load', async () => {
    api.getAllTips.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce([tip('a', 'Basil in water')]);
    api.getMyTips.mockResolvedValue([]);
    wrap(<MakeFoodLastPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByTestId('tip')).toHaveLength(1);
  });
});
