import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ThemeProvider } from '../context/ThemeContext';
import { PreferencesProvider } from '../preferences/PreferencesContext';

vi.mock('../api', () => ({ estimateLines: vi.fn(), confirmReceiptScan: vi.fn() }));
import { estimateLines, confirmReceiptScan } from '../api';
import TypedListModal from './TypedListModal';

const wrap = (ui: React.ReactNode) => render(<PreferencesProvider><ThemeProvider>{ui}</ThemeProvider></PreferencesProvider>);

describe('Type a list (research wave 5)', () => {
  beforeEach(() => { vi.clearAllMocks(); (confirmReceiptScan as any).mockResolvedValue({ added: 2, merged: 0 }); });

  it('lines become the same review list with their guesses, and one tap adds them all', async () => {
    (estimateLines as any).mockResolvedValue({ lines: [
      { price: { cents: 411, unit: 'gallon', source: 'yours', as_of: '2026-09' },
        date: { expiry_date: null, source: 'package', rough: false, foodkeeper_id: 27 } },
      { price: null, date: { expiry_date: '2026-11-20', source: 'foodkeeper', rough: false, foodkeeper_id: 21 } },
    ] });
    const onSuccess = vi.fn();
    wrap(<TypedListModal isOpen onClose={() => {}} onSuccess={onSuccess} />);
    fireEvent.change(screen.getByLabelText('One item per line'), { target: { value: '2 milk\neggs' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check these' }));
    expect(await screen.findByText(/about \$4\.11 a gallon, your last price/)).toBeInTheDocument();
    expect(screen.getByText('Use the date on the package.')).toBeInTheDocument();
    expect((estimateLines as any).mock.calls[0][0]).toEqual([{ name: 'milk' }, { name: 'eggs' }]);
    fireEvent.click(screen.getByRole('button', { name: 'Looks right, add 2 items' }));
    await waitFor(() => expect(confirmReceiptScan).toHaveBeenCalled());
    const sent = (confirmReceiptScan as any).mock.calls[0][0];
    expect(sent.map((i: any) => [i.name, i.quantity, i.date_source])).toEqual([['milk', 2, null], ['eggs', 1, 'estimate']]);
    expect(onSuccess).toHaveBeenCalledWith(2, 0);
  });

  it('an empty list cannot be checked', () => {
    wrap(<TypedListModal isOpen onClose={() => {}} onSuccess={() => {}} />);
    expect(screen.getByRole('button', { name: 'Check these' })).toBeDisabled();
  });
});
