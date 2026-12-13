import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';

vi.mock('../../api', () => ({ getLastPrice: vi.fn(), addTypedPrice: vi.fn() }));
import { getLastPrice, addTypedPrice } from '../../api';
import { LastPrice } from './LastPrice';

const wrap = () => render(<PreferencesProvider><ThemeProvider><LastPrice itemId={5} /></ThemeProvider></PreferencesProvider>);

describe('LastPrice (research wave 4, 5f part B)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('says what was paid, where and when', async () => {
    (getLastPrice as ReturnType<typeof vi.fn>).mockResolvedValue({ unit_price_cents: 398, quantity: 1, currency: 'USD', store: 'Costco', source: 'receipt', bought_on: '2026-10-22' });
    wrap();
    expect(await screen.findByText(/Last paid \$3\.98 at Costco/)).toBeInTheDocument();
    expect(getLastPrice).toHaveBeenCalledWith({ item_id: 5 });
  });

  it('takes a typed price in cents and shows it', async () => {
    (getLastPrice as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ unit_price_cents: 250, quantity: 1, currency: 'USD', store: null, source: 'typed', bought_on: '2026-10-23' });
    (addTypedPrice as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
    wrap();
    expect(await screen.findByText('No price yet.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add what you paid' }));
    fireEvent.change(screen.getByLabelText('Amount paid'), { target: { value: '2.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save price' }));
    await waitFor(() => expect(addTypedPrice).toHaveBeenCalledWith(5, 250, null));
    expect(await screen.findByText(/Last paid \$2\.50 on .* · typed/)).toBeInTheDocument();
  });
});
