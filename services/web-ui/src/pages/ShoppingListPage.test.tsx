import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ThemeProvider } from '../context/ThemeContext';
import { PreferencesProvider } from '../preferences/PreferencesContext';
import { ToastProvider } from '../components/Toast';
import { DialogProvider } from '../components/DialogProvider';
import type { ShoppingItem } from '../types';

const api = vi.hoisted(() => ({
  getShoppingList: vi.fn(), addShoppingItem: vi.fn(), updateShoppingItem: vi.fn(), deleteShoppingItem: vi.fn(),
  clearCheckedShoppingItems: vi.fn(), importCheckedToInventory: vi.fn(), suggestLowStock: vi.fn(),
  getShopStores: vi.fn(), createShopStore: vi.fn(), updateShopStore: vi.fn(), deleteShopStore: vi.fn(),
}));
vi.mock('../api', async (orig) => ({ ...(await orig<typeof import('../api')>()), ...api }));

import { ShoppingListPage } from './ShoppingListPage';

// Priya's demo list: four to get, two already ticked.
const list = (): ShoppingItem[] => [
  { id: 1, name: 'Milk', quantity: 1, checked: false, category: 'Dairy', aisle: 'dairy' },
  { id: 2, name: 'Bread', quantity: 2, checked: false, category: 'Bakery', aisle: 'bakery' },
  { id: 3, name: 'Olive Oil', quantity: 1, checked: false, category: 'Oils & Vinegars', aisle: 'pantry', store_id: 2 },
  { id: 4, name: 'Chicken Thighs', quantity: 1, checked: false, category: 'Uncategorized', aisle: 'meat' },
  { id: 5, name: 'Bananas', quantity: 1, checked: true, category: 'Produce', aisle: 'produce' },
  { id: 6, name: 'Paper Towels', quantity: 1, checked: true, category: 'Household', aisle: 'household' },
];
const AISLES = ['produce', 'bakery', 'deli', 'meat', 'dairy', 'breakfast', 'pantry', 'baking', 'snacks', 'drinks', 'alcohol', 'frozen', 'household', 'personal', 'pet', 'other'];
const stores = () => [
  { id: 1, name: "Trader Joe's", aisle_order: ['dairy', ...AISLES.filter(a => a !== 'dairy')] },
  { id: 2, name: 'Costco', aisle_order: AISLES },
];

const page = () => render(
  <PreferencesProvider><ThemeProvider><ToastProvider><DialogProvider><ShoppingListPage /></DialogProvider></ToastProvider></ThemeProvider></PreferencesProvider>,
);
const toGet = () => screen.getByRole('region', { name: /^To get/ });
const basket = () => screen.getByRole('complementary', { name: /^In the basket/ });

beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset());
  api.getShoppingList.mockResolvedValue(list());
  api.getShopStores.mockResolvedValue({ stores: stores(), aisles: AISLES });
  localStorage.clear(); // the store pick and any queue a test left behind
});
const headings = () => within(toGet()).getAllByRole('heading', { level: 3 }).map(h => h.textContent?.replace(/\d+$/, ''));

describe('ShoppingListPage', () => {
  it('splits the list into what is left to get and the basket', async () => {
    page();
    await screen.findByText('Milk');
    expect(within(toGet()).getAllByRole('listitem')).toHaveLength(4);
    expect(within(basket()).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('img', { name: '2 of 6 in the basket' })).toBeInTheDocument();
  });

  it('shows a quantity as ×2 and groups what is left by aisle in the usual walk', async () => {
    page();
    await screen.findByText('Bread');
    expect(screen.getByText('×2')).toBeInTheDocument();
    expect(screen.queryByText(/Qty/)).toBeNull();
    expect(headings()).toEqual(['Bakery', 'Meat and seafood', 'Dairy and eggs', 'Pasta, rice and cans']);
    expect(screen.queryByText('Uncategorized')).toBeNull();
  });

  it("at a store, follows that store's aisle order and folds away another store's items", async () => {
    page();
    await screen.findByText('Milk');
    fireEvent.click(await screen.findByRole('button', { name: /Trader Joe's/ }));
    expect(headings()).toEqual(['Dairy and eggs', 'Bakery', 'Meat and seafood']);
    const fold = within(toGet()).getByRole('button', { name: '1 for Costco' });
    expect(within(toGet()).queryByText('Olive Oil')).toBeNull();
    fireEvent.click(fold);
    expect(within(toGet()).getByText('Olive Oil')).toBeInTheDocument();
    expect(localStorage.getItem('pp-shop-store')).toBe('1');
  });

  it('adds to the store you are shopping at', async () => {
    localStorage.setItem('pp-shop-store', '1');
    api.addShoppingItem.mockResolvedValue({ id: 9, name: 'Eggs', quantity: 1, checked: false, aisle: 'dairy' });
    page();
    await screen.findByText('Milk');
    await waitFor(() => expect(screen.getByRole('button', { name: /Trader Joe's/ })).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.change(screen.getByLabelText('New item'), { target: { value: 'Eggs' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(api.addShoppingItem).toHaveBeenCalledWith(expect.objectContaining({ name: 'Eggs', quantity: 1, category: 'Uncategorized', store_id: 1 })));
  });

  it('moves an item to another store and aisle', async () => {
    api.updateShoppingItem.mockImplementation(async (id: number, u: Partial<ShoppingItem>) => ({ ...list().find(i => i.id === id)!, ...u, aisle_set: true }));
    page();
    fireEvent.click(await screen.findByRole('button', { name: 'Where to get Milk' }));
    const dlg = await screen.findByRole('dialog', { name: 'Where to get Milk' });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Costco', pressed: false }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Frozen' }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.updateShoppingItem).toHaveBeenCalledWith(1, { store_id: 2, aisle: 'frozen' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('adds a store and starts shopping there', async () => {
    api.createShopStore.mockResolvedValue({ id: 3, name: 'Market', aisle_order: AISLES });
    page();
    await screen.findByText('Milk');
    fireEvent.click(screen.getByRole('button', { name: 'Add a store' }));
    fireEvent.change(await screen.findByLabelText('Store name'), { target: { value: 'Market' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add store' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Market/ })).toHaveAttribute('aria-pressed', 'true'));
    expect(api.createShopStore).toHaveBeenCalledWith('Market');
  });

  it('says why a store name was refused', async () => {
    api.createShopStore.mockRejectedValue({ isAxiosError: true, response: { status: 409, data: { detail: { code: 'store_exists' } } } });
    page();
    await screen.findByText('Milk');
    fireEvent.click(screen.getByRole('button', { name: 'Add a store' }));
    fireEvent.change(await screen.findByLabelText('Store name'), { target: { value: 'Costco' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add store' }));
    expect(await screen.findByText('You already have a store with that name.')).toBeInTheDocument();
  });

  it('still lists everything when the stores cannot load', async () => {
    api.getShopStores.mockRejectedValue(new Error('down'));
    page();
    await screen.findByText('Milk');
    expect(within(toGet()).getAllByRole('listitem')).toHaveLength(4);
  });

  it('moves a ticked item into the basket', async () => {
    api.updateShoppingItem.mockImplementation(async (id: number, u: Partial<ShoppingItem>) => ({ ...list().find(i => i.id === id)!, ...u }));
    page();
    fireEvent.click(await screen.findByRole('button', { name: 'Put Milk in the basket' }));
    await waitFor(() => expect(within(basket()).getByText('Milk')).toBeInTheDocument());
    expect(api.updateShoppingItem).toHaveBeenCalledWith(1, { checked: true });
    expect(within(toGet()).queryByText('Milk')).toBeNull();
  });

  it('puts the basket in the pantry', async () => {
    api.importCheckedToInventory.mockResolvedValue({ added_count: 2 });
    page();
    await screen.findByText('Milk');
    fireEvent.click(within(basket()).getByRole('button', { name: /Put 2 in the pantry/ }));
    await waitFor(() => expect(screen.queryByRole('complementary', { name: /^In the basket/ })).toBeNull());
    expect(api.importCheckedToInventory).toHaveBeenCalled();
    expect(await screen.findByText('2 items are in the pantry now')).toBeInTheDocument();
  });

  it('adds an item with the quantity from the stepper', async () => {
    api.addShoppingItem.mockResolvedValue({ id: 9, name: 'Eggs', quantity: 3, checked: false });
    page();
    await screen.findByText('Milk');
    fireEvent.change(screen.getByLabelText('New item'), { target: { value: 'Eggs' } });
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(api.addShoppingItem).toHaveBeenCalledWith(expect.objectContaining({ name: 'Eggs', quantity: 3, category: 'Uncategorized' })));
    expect(screen.getByLabelText('New item')).toHaveValue('');
  });

  it('has no basket and no ring for an empty list', async () => {
    api.getShoppingList.mockResolvedValue([]);
    page();
    expect(await screen.findByText('Your shopping list is empty')).toBeInTheDocument();
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.queryByRole('img', { name: /in the basket/ })).toBeNull();
  });

  it('says when there is no signal and turns off what needs the server', async () => {
    api.updateShoppingItem.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }));
    page();
    fireEvent.click(await screen.findByRole('button', { name: 'Put Milk in the basket' }));
    const line = (await screen.findByText(/^No signal/)).closest('p')!;
    expect(line).toHaveTextContent('1 change waiting.');
    expect(within(basket()).getByText('Milk')).toBeInTheDocument();
    expect(within(basket()).getByRole('button', { name: /Put 3 in the pantry/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add a store' })).toBeDisabled();
  });

  it('keeps the basket buttons off until waiting ticks have reached the server', async () => {
    let send!: () => void;
    api.updateShoppingItem
      .mockRejectedValueOnce(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }))
      .mockImplementationOnce((id: number, u: Partial<ShoppingItem>) => new Promise(r => { send = () => r({ ...list().find(i => i.id === id)!, ...u }); }));
    page();
    fireEvent.click(await screen.findByRole('button', { name: 'Put Milk in the basket' }));
    await screen.findByText(/^No signal/);
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await screen.findByText(/^Saving 1 change/); // the signal is back, the tick is on its way
    expect(within(basket()).getByRole('button', { name: /in the pantry/ })).toBeDisabled();
    expect(within(basket()).getByRole('button', { name: 'Clear the basket' })).toBeDisabled();
    await act(async () => { send(); });
    await waitFor(() => expect(within(basket()).getByRole('button', { name: /in the pantry/ })).toBeEnabled());
  });
});
