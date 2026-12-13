import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { ThemeProvider } from '../../context/ThemeContext';
import { PreferencesProvider } from '../../preferences/PreferencesContext';

const toast = { show: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() };
vi.mock('../Toast', () => ({ useToast: () => toast }));
vi.mock('../../api', () => ({ getDateEstimate: vi.fn(() => Promise.resolve(null)), changeItemDate: vi.fn(), getLastPrice: vi.fn(() => Promise.resolve(null)), addTypedPrice: vi.fn(), addShoppingItem: vi.fn(() => Promise.resolve({})),
  uploadItemPhoto: vi.fn(), reportItemPicture: vi.fn(), removeItemPhoto: vi.fn(), showItemPictureAgain: vi.fn(),
  answerCheckin: vi.fn(() => Promise.resolve({})), getItemTips: vi.fn(() => Promise.resolve({ item_id: 7, product: null, storage: null, tips: [], freeze: null, source: null })) }));

import { changeItemDate, addShoppingItem, answerCheckin } from '../../api';
import ItemPage from './ItemPage';
import { EditItemModal } from '../EditItemModal';
import type { Item } from '../../types';

const wrap = (ui: React.ReactNode) => render(<PreferencesProvider><ThemeProvider>{ui}</ThemeProvider></PreferencesProvider>);
const YOGURT: Item = { id: 7, name: 'Greek Yogurt', quantity: 4, location: 'Refrigerator', category: 'Dairy', brand: 'Chobani', expiry_date: '2030-01-10', date_kind: 'best_before' } as Item;

function page(item: Item = YOGURT, more: Partial<React.ComponentProps<typeof ItemPage>> = {}) {
  const props = { item, onClose: vi.fn(), onEditAll: vi.fn(), onSave: vi.fn(() => Promise.resolve({})), onChanged: vi.fn(),
    locations: ['Pantry', 'Refrigerator', 'Freezer'], categories: ['Dairy', 'Produce'], ...more };
  wrap(<ItemPage {...props} />);
  return props;
}

describe('the item page (option B, 2026-12-08)', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('leads with the name, three actions and the facts', () => {
    page();
    expect(screen.getByRole('heading', { name: 'Greek Yogurt' })).toBeInTheDocument();
    const acts = within(screen.getByTestId('item-actions'));
    expect(acts.getAllByRole('button').map(b => b.textContent?.trim())).toEqual(['Used one', 'I opened it', 'Moved to the freezer']);
    expect(screen.getByText('Best before')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Brand Chobani/ })).toBeInTheDocument();
  });

  it('"Used one" takes one out while there are more, and keeps the item', async () => {
    const p = page();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Used one' })); });
    expect(p.onSave).toHaveBeenCalledWith(7, { quantity: 3 });
    expect(answerCheckin).not.toHaveBeenCalled();
    expect(p.onClose).not.toHaveBeenCalled();
  });

  it('"Used it" on the last one is the check-in answer: the item leaves and the page closes', async () => {
    const p = page({ ...YOGURT, quantity: 1 });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Used it' })); });
    expect(answerCheckin).toHaveBeenCalledWith(7, 'used');
    expect(p.onChanged).toHaveBeenCalled();
    expect(p.onClose).toHaveBeenCalled();
  });

  it('changes the place and the kind in place, saved at once', async () => {
    const p = page();
    await act(async () => { fireEvent.change(screen.getByLabelText('Where'), { target: { value: 'Freezer' } }); });
    expect(p.onSave).toHaveBeenCalledWith(7, { location: 'Freezer' });
    await act(async () => { fireEvent.change(screen.getByLabelText('Kind of food'), { target: { value: 'Produce' } }); });
    expect(p.onSave).toHaveBeenCalledWith(7, { category: 'Produce' });
  });

  it('sends the date and brand rows, and "Edit everything", to the form', () => {
    const p = page();
    fireEvent.click(screen.getByRole('button', { name: /^Date / }));
    expect(p.onEditAll).toHaveBeenCalledWith('expiry');
    fireEvent.click(screen.getByRole('button', { name: /Brand Chobani/ }));
    expect(p.onEditAll).toHaveBeenCalledWith('brand');
    fireEvent.click(screen.getByRole('button', { name: /Edit everything/ }));
    expect(p.onEditAll).toHaveBeenLastCalledWith();
  });

  it('hides "I opened it" once opened and "Moved to the freezer" in the freezer, and offers the undo', () => {
    page({ ...YOGURT, location: 'Freezer', opened_on: '2029-12-30', undo_action: 'frozen' } as Item);
    const acts = within(screen.getByTestId('item-actions'));
    expect(acts.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Undo freezer' })).toBeInTheDocument();
  });

  it('runs the opened date action and reloads, without closing', async () => {
    (changeItemDate as ReturnType<typeof vi.fn>).mockResolvedValue({ item: { ...YOGURT, expiry_date: '2030-01-05' }, date_changed: true });
    const p = page();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /I opened it/ })); });
    expect(changeItemDate).toHaveBeenCalledWith(7, 'opened');
    expect(p.onChanged).toHaveBeenCalled();
    expect(p.onClose).not.toHaveBeenCalled();
  });

  it('puts it on the shopping list', async () => {
    page();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Add to shopping list/ })); });
    expect(addShoppingItem).toHaveBeenCalledWith({ name: 'Greek Yogurt', quantity: 1, category: 'Dairy' });
    expect(toast.success).toHaveBeenCalled();
  });

  it('the form opens at More options when the brand row sent the person there', () => {
    wrap(<EditItemModal item={YOGURT} focus="brand" onClose={vi.fn()} onSave={vi.fn()} locations={['Refrigerator']} categories={['Dairy']} />);
    expect(screen.getByLabelText('Brand')).toHaveValue('Chobani');
  });

  it('the form folds places beyond four, and still shows the saved one (2026-12-08)', () => {
    const places = ['Pantry', 'Counter', 'Freezer', 'Garage', 'Kitchen Cabinet', 'Storage Room', 'Refrigerator'];
    wrap(<EditItemModal item={YOGURT} onClose={vi.fn()} onSave={vi.fn()} locations={places} categories={['Dairy']} />);
    const group = within(screen.getByRole('radiogroup', { name: 'Where does it live?' }));
    expect(group.getAllByRole('radio').map(r => r.textContent)).toEqual(['Pantry', 'Counter', 'Freezer', 'Garage', 'Refrigerator']);
    expect(group.getByRole('radio', { name: 'Refrigerator' })).toHaveAttribute('aria-checked', 'true');
    expect(group.getByRole('button', { name: /2 more places/ })).toBeInTheDocument();
  });
});
