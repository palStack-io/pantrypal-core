import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';

vi.mock('../../api', () => ({ estimateLines: vi.fn() }));
import { estimateLines } from '../../api';
import PriceEstimateHint from './PriceEstimateHint';

const wrap = (ui: React.ReactNode) => render(<PreferencesProvider><ThemeProvider>{ui}</ThemeProvider></PreferencesProvider>);

describe('a single add shows its price guess (research wave 5)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('says about $X with its source and asks for help correcting it', async () => {
    (estimateLines as any).mockResolvedValue({ lines: [{ price: { cents: 399, unit: null, source: 'yours', as_of: '2026-10-01' }, date: null }] });
    wrap(<PriceEstimateHint name="Large eggs" category="Dairy" />);
    expect(await screen.findByText(/about \$3\.99, your last price/, {}, { timeout: 2000 })).toBeInTheDocument();
    expect(screen.getByText(/These are our best guesses/)).toBeInTheDocument();
  });

  it('shows nothing without a guess or for a too-short name', async () => {
    (estimateLines as any).mockResolvedValue({ lines: [{ price: null, date: null }] });
    const { container } = wrap(<PriceEstimateHint name="Saffron" category="Spices" />);
    await waitFor(() => expect(estimateLines).toHaveBeenCalled(), { timeout: 2000 });
    expect(container.textContent).toBe('');
    const short = wrap(<PriceEstimateHint name="a" category="Dairy" />);
    expect(short.container.textContent).toBe('');
  });
});
