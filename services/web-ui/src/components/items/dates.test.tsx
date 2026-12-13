import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
vi.mock('../Toast', () => ({ useToast: () => toast }));
vi.mock('../../api', () => ({ getDateEstimate: vi.fn(), changeItemDate: vi.fn(), getLastPrice: vi.fn(() => Promise.resolve(null)), addTypedPrice: vi.fn() }));  // the last two: part B's LastPrice in the edit sheet

import { getDateEstimate, changeItemDate } from '../../api';
import { DateEstimateHint } from './DateEstimateHint';
import { rangeText } from './dateEstimateText';
import { EditItemModal } from '../EditItemModal';

const wrap = (ui: React.ReactNode) => render(<PreferencesProvider><ThemeProvider>{ui}</ThemeProvider></PreferencesProvider>);
const YOGURT = { product: { id: 33, name: 'Yogurt', name_es: 'Yogur' }, place: 'fridge' as const, days: [7, 14] as [number, number], expiry_date: '2026-10-29' };

describe('FoodKeeper dates on the web (research wave 4, 5f)', () => {
  beforeEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });

  it('reads FoodKeeper ranges back in their own units', () => {
    expect(rangeText([7, 14])).toBe('1 to 2 weeks');
    expect(rangeText([180, 360])).toBe('6 to 12 months');
    expect(rangeText([3, 5])).toBe('3 to 5 days');
    expect(rangeText([730, 730])).toBe('2 years');
  });

  it('offers an "about" date only when asked, and says where it came from', async () => {
    (getDateEstimate as ReturnType<typeof vi.fn>).mockResolvedValue(YOGURT);
    const onUse = vi.fn();
    wrap(<DateEstimateHint name="Greek Yogurt" category="Dairy" location="Refrigerator" value="" fromEstimate={false} onUse={onUse} />);
    const hint = await screen.findByTestId('date-estimate', {}, { timeout: 2000 });
    expect(hint).toHaveTextContent('USDA FoodKeeper: Yogurt keeps about 1 to 2 weeks in the fridge.');
    expect(onUse).not.toHaveBeenCalled();                         // never filled in by itself
    fireEvent.click(screen.getByRole('button', { name: /Use about/ }));
    expect(onUse).toHaveBeenCalledWith(YOGURT);
  });

  it('says to go by the package when FoodKeeper does, and shows nothing when unsure', async () => {
    (getDateEstimate as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ product: { id: 27, name: 'Milk' }, place: 'fridge', package: true });
    const { unmount } = wrap(<DateEstimateHint name="Whole Milk" category="Dairy" location="Refrigerator" value="" fromEstimate={false} onUse={vi.fn()} />);
    expect(await screen.findByTestId('date-estimate', {}, { timeout: 2000 })).toHaveTextContent('date on the package for Milk');
    unmount();
    (getDateEstimate as ReturnType<typeof vi.fn>).mockResolvedValueOnce(null);
    wrap(<DateEstimateHint name="Chickpeas" category="Canned Goods" location="Pantry" value="" fromEstimate={false} onUse={vi.fn()} />);
    await waitFor(() => expect(getDateEstimate).toHaveBeenCalledTimes(2), { timeout: 2000 });
    expect(screen.queryByTestId('date-estimate')).toBeNull();
  });

  const ITEM = { id: 5, name: 'Ketchup', quantity: 1, location: 'Pantry', category: 'Condiments', expiry_date: '2027-10-01' };

  it('"I opened it" saves at once, closes, and offers Undo', async () => {
    (changeItemDate as ReturnType<typeof vi.fn>).mockResolvedValue({ item: { ...ITEM, expiry_date: '2027-04-20' }, date_changed: true });
    const onClose = vi.fn(), onDateChanged = vi.fn();
    wrap(<EditItemModal item={ITEM} onClose={onClose} onSave={vi.fn()} onDateChanged={onDateChanged} locations={['Pantry']} categories={['Condiments']} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /I opened it/ })); });
    expect(changeItemDate).toHaveBeenCalledWith(5, 'opened');
    expect(onClose).toHaveBeenCalled();
    expect(onDateChanged).toHaveBeenCalled();
    const shown = toast.show.mock.calls[0][0];
    expect(shown.message).toMatch(/^Opened\. Now good until about/);
    expect(shown.action.label).toBe('Undo');
  });

  it('an opened pantry item that FoodKeeper times for the fridge says to keep it there', async () => {
    (changeItemDate as ReturnType<typeof vi.fn>).mockResolvedValue({ item: { ...ITEM, expiry_date: '2027-04-20' }, date_changed: true, keep_in_fridge: true });
    wrap(<EditItemModal item={ITEM} onClose={vi.fn()} onSave={vi.fn()} locations={['Pantry']} categories={['Condiments']} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /I opened it/ })); });
    expect(toast.show.mock.calls[0][0].message).toMatch(/^Opened\. Keep it in the fridge now/);
  });

  it('a refusal explains itself and changes nothing', async () => {
    (changeItemDate as ReturnType<typeof vi.fn>).mockRejectedValue({ response: { status: 409, data: { detail: 'past_use_by' } } });
    const onClose = vi.fn();
    wrap(<EditItemModal item={{ ...ITEM, location: 'Refrigerator' }} onClose={onClose} onSave={vi.fn()} locations={['Refrigerator']} categories={['Condiments']} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Moved to the freezer/ })); });
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/past its use-by date/));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('hides actions that no longer apply', () => {
    wrap(<EditItemModal item={{ ...ITEM, location: 'Freezer', opened_on: '2026-10-01' }} onClose={vi.fn()} onSave={vi.fn()} locations={['Freezer']} categories={['Condiments']} />);
    expect(screen.queryByRole('button', { name: /I opened it/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Moved to the freezer/ })).toBeNull();
  });
});
