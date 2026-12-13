import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
vi.mock('../Toast', () => ({ useToast: () => toast }));
vi.mock('../../api', () => ({
  getItems: vi.fn(() => Promise.resolve([])), getDateEstimate: vi.fn(() => Promise.resolve(null)), getPriceEstimate: vi.fn(() => Promise.resolve(null)),
  getItemEstimates: vi.fn(() => Promise.resolve({ items: [] })), changeItemDate: vi.fn(), getLastPrice: vi.fn(() => Promise.resolve(null)), addTypedPrice: vi.fn(),
  getFeatures: vi.fn(() => Promise.resolve({})), readDate: vi.fn(),
  getItemStats: vi.fn(() => Promise.resolve({ locations: [] })), getPictureKey: vi.fn(() => Promise.resolve(null)),
}));
import * as api from '../../api';

import { AddItemModal } from '../AddItemModal';
import { EditItemModal } from '../EditItemModal';
import { placeKind } from './ItemFormKit';

const wrap = (ui: React.ReactNode) => render(<PreferencesProvider><ThemeProvider>{ui}</ThemeProvider></PreferencesProvider>);
const LOCS = ['Pantry', 'Fridge', 'Freezer'];

describe('item form kit (form-kit wave, 2026-11-18)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('knows a fridge from a freezer in English and Spanish', () => {
    expect(placeKind('Fridge')).toBe('fridge');
    expect(placeKind('Refrigerator')).toBe('fridge');
    expect(placeKind('Nevera')).toBe('fridge');
    expect(placeKind('Chest freezer')).toBe('freezer');
    expect(placeKind('Despensa')).toBe('pantry');
    expect(placeKind('Garage')).toBe('other');
  });

  it('draws the card as you type, and the button counts what you add', () => {
    wrap(<AddItemModal onClose={vi.fn()} onAdd={vi.fn()} locations={LOCS} categories={['Dairy']} />);
    const preview = screen.getByTestId('item-preview');
    expect(preview).toHaveTextContent('New item');
    fireEvent.change(screen.getByLabelText('What is it?'), { target: { value: 'Greek yogurt' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Fridge' }));
    fireEvent.click(screen.getByRole('button', { name: 'Increase quantity' }));
    expect(preview).toHaveTextContent('Greek yogurt');
    expect(preview).toHaveTextContent('Fridge');
    expect(preview).toHaveTextContent('×2');
    expect(screen.getByRole('radio', { name: 'Fridge' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Add 2 to pantry' })).toBeInTheDocument();
  });

  it('keeps the rare fields folded, and "Add another after" keeps the place', async () => {
    const onAdd = vi.fn(() => Promise.resolve({ id: 1, name: 'Milk' }));
    const onClose = vi.fn();
    wrap(<AddItemModal onClose={onClose} onAdd={onAdd as never} locations={LOCS} categories={['Dairy']} />);
    expect(screen.queryByLabelText('Brand')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /More options/ }));
    expect(screen.getByLabelText('Brand')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('What is it?'), { target: { value: 'Milk' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Fridge' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Kind of food' }), { target: { value: 'Dairy' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Add another after' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Add to pantry' })); });

    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ name: 'Milk', location: 'Fridge', category: 'Dairy', quantity: 1 }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('What is it?')).toHaveValue('');
    expect(screen.getByRole('radio', { name: 'Fridge' })).toHaveAttribute('aria-checked', 'true');
  });

  it('the preview shows the picture the name matches (design pass 2026-12-03)', async () => {
    vi.useFakeTimers();
    vi.mocked(api.getPictureKey).mockResolvedValue('greek_yogurt');
    wrap(<AddItemModal onClose={vi.fn()} onAdd={vi.fn()} locations={LOCS} categories={['Dairy']} />);
    expect(screen.queryByTestId('item-preview-picture')).toBeNull();
    fireEvent.change(screen.getByLabelText('What is it?'), { target: { value: 'Greek yogurt' } });
    await act(async () => { vi.advanceTimersByTime(350); });
    vi.useRealTimers();
    expect(api.getPictureKey).toHaveBeenCalledWith('Greek yogurt', null, expect.anything());
    expect(await screen.findByTestId('item-preview-picture')).toHaveAttribute('src', expect.stringContaining('/greek_yogurt.webp'));
  });

  it('Add item has no Read date with AI button (Core has no AI)', () => {
    wrap(<AddItemModal onClose={vi.fn()} onAdd={vi.fn()} locations={LOCS} categories={['Dairy']} />);
    expect(screen.queryByRole('button', { name: /read.*(ai|photo)|with ai/i })).toBeNull();
    expect(document.body.textContent ?? '').not.toMatch(/\bAI\b/);
  });

  it('places: the four used most first, the rest behind "N more places"', async () => {
    const places = ['Pantry', 'Fridge', 'Freezer', 'Counter', 'Garage', 'Basement'];
    vi.mocked(api.getItemStats).mockResolvedValue({ locations: [{ name: 'Garage', count: 30 }, { name: 'Fridge', count: 20 }, { name: 'Counter', count: 9 }, { name: 'Pantry', count: 2 }] } as never);
    wrap(<AddItemModal onClose={vi.fn()} onAdd={vi.fn()} locations={places} categories={['Dairy']} />);
    const group = screen.getByRole('radiogroup', { name: 'Where does it live?' });
    await screen.findByRole('radio', { name: 'Garage' });
    expect(within(group).getAllByRole('radio').map(r => r.textContent)).toEqual(['Garage', 'Fridge', 'Counter', 'Pantry']);
    fireEvent.click(within(group).getByRole('button', { name: '2 more places' }));
    expect(within(group).getAllByRole('radio')).toHaveLength(6);
  });

  it('edit keeps a place that is no longer in the list instead of clearing it', () => {
    const item = { id: 9, name: 'Peas', quantity: 3, location: 'Old shed', category: 'Frozen', expiry_date: '' };
    wrap(<EditItemModal item={item} onClose={vi.fn()} onSave={vi.fn()} locations={LOCS} categories={['Frozen']} />);
    const group = screen.getByRole('radiogroup', { name: 'Where does it live?' });
    expect(within(group).getByRole('radio', { name: 'Old shed' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
  });
});

describe('ItemPreview spans (2026-11-29)', () => {
  it('long dates read in years and months like the card, not "730 days"', async () => {
    const { render, screen } = await import('@testing-library/react');
    const { ItemPreview } = await import('./ItemFormKit');
    const d = new Date(); d.setDate(d.getDate() + 735);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    render(<ItemPreview name="Paprika" brand="" category="Spices" location="Pantry" quantity={1} expiry={iso} isDark={false} />);
    expect(screen.getByText('2 years left')).toBeTruthy();
  });
});
