import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ShoppingItem } from '../types';

const api = vi.hoisted(() => ({
  getShoppingList: vi.fn(), addShoppingItem: vi.fn(), updateShoppingItem: vi.fn(), deleteShoppingItem: vi.fn(),
  clearCheckedShoppingItems: vi.fn(), importCheckedToInventory: vi.fn(), suggestLowStock: vi.fn(),
}));
vi.mock('../api', async (orig) => ({ ...(await orig<typeof import('../api')>()), ...api }));

import { useShoppingItems } from './useShoppingItems';

const milk = (): ShoppingItem => ({ id: 1, name: 'Milk', quantity: 1, checked: false });
const bread = (): ShoppingItem => ({ id: 2, name: 'Bread', quantity: 1, checked: false });
const noAnswer = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const focus = () => act(async () => { window.dispatchEvent(new Event('focus')); });

let list: ShoppingItem[];
beforeEach(() => {
  Object.values(api).forEach(f => f.mockReset());
  localStorage.clear();
  list = [milk()];
  api.getShoppingList.mockImplementation(async () => list.map(i => ({ ...i })));
});
afterEach(() => vi.useRealTimers());

const mount = async () => {
  const h = renderHook(() => useShoppingItems());
  await waitFor(() => expect(h.result.current.loading).toBe(false));
  return h;
};

describe('live', () => {
  it("shows another member's change on the next read", async () => {
    const h = await mount();
    list = [bread(), milk()];
    await focus();
    await waitFor(() => expect(h.result.current.items.map(i => i.name)).toEqual(['Bread', 'Milk']));
  });

  it('drops a read that started before our own change', async () => {
    const h = await mount();
    let answer!: (v: ShoppingItem[]) => void;
    api.getShoppingList.mockImplementationOnce(() => new Promise(r => { answer = r; }));
    await focus(); // a read goes out, still holding the unticked milk
    api.updateShoppingItem.mockResolvedValue({ ...milk(), checked: true });
    await act(async () => { await h.result.current.toggleChecked(1); });
    await act(async () => { answer([milk()]); });
    expect(h.result.current.items[0].checked).toBe(true);
  });

  it('keeps a removed item hidden through its undo, then deletes it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.deleteShoppingItem.mockResolvedValue(undefined);
    const h = await mount();
    act(() => { h.result.current.deleteItem(1); });
    expect(h.result.current.items).toEqual([]);
    await focus(); // the server still has it during the undo window
    expect(h.result.current.items).toEqual([]);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(api.deleteShoppingItem).toHaveBeenCalledWith(1);
  });

  it('undo brings it back and sends nothing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const h = await mount();
    let undo!: () => void;
    act(() => { undo = h.result.current.deleteItem(1); });
    act(() => undo());
    await act(async () => { await vi.advanceTimersByTimeAsync(6000); });
    expect(h.result.current.items.map(i => i.name)).toEqual(['Milk']);
    expect(api.deleteShoppingItem).not.toHaveBeenCalled();
  });
});

describe('offline', () => {
  it('keeps an add with no answer, shows it, and sends it again with the same client id', async () => {
    const h = await mount();
    api.addShoppingItem.mockRejectedValueOnce(noAnswer());
    await act(async () => { await h.result.current.addItem({ name: 'Eggs' }); });
    expect(h.result.current.offline).toBe(true);
    expect(h.result.current.pending).toBe(1);
    expect(h.result.current.items[0].name).toBe('Eggs');
    const cid = api.addShoppingItem.mock.calls[0][0].client_id;
    expect(cid).toBeTruthy();
    expect(JSON.parse(localStorage.getItem('pp-shop-queue:household')!)).toHaveLength(1);

    api.addShoppingItem.mockImplementation(async (d: Partial<ShoppingItem>) => { const saved = { id: 7, name: 'Eggs', quantity: 1, checked: !!d.checked, client_id: d.client_id }; list = [saved, ...list]; return saved; });
    await focus();
    await waitFor(() => expect(h.result.current.pending).toBe(0));
    expect(api.addShoppingItem.mock.calls[1][0].client_id).toBe(cid);
    expect(h.result.current.offline).toBe(false);
    expect(h.result.current.items.filter(i => i.name === 'Eggs')).toHaveLength(1);
    expect(localStorage.getItem('pp-shop-queue:household')).toBeNull();
  });

  it('a tick on an item still waiting to be added goes with the add', async () => {
    const h = await mount();
    api.addShoppingItem.mockRejectedValueOnce(noAnswer());
    let temp!: ShoppingItem;
    await act(async () => { temp = await h.result.current.addItem({ name: 'Eggs' }); });
    await act(async () => { await h.result.current.toggleChecked(temp.id); });
    expect(api.updateShoppingItem).not.toHaveBeenCalled();
    // Like the real server: a new item is always unticked, whatever the add says.
    api.addShoppingItem.mockImplementation(async (d: Partial<ShoppingItem>) => ({ id: 7, name: 'Eggs', quantity: 1, checked: false, client_id: d.client_id }));
    api.updateShoppingItem.mockImplementation(async (id: number, u: Partial<ShoppingItem>) => ({ id, name: 'Eggs', quantity: 1, checked: false, ...u }));
    await focus();
    await waitFor(() => expect(h.result.current.pending).toBe(0));
    expect(api.addShoppingItem.mock.calls[1][0]).toMatchObject({ name: 'Eggs' });
    expect(api.updateShoppingItem).toHaveBeenCalledWith(7, { checked: true });
  });

  it('ticks offline as an end state, and treats a 404 on the way out as done', async () => {
    const h = await mount();
    api.updateShoppingItem.mockRejectedValueOnce(noAnswer());
    await act(async () => { await h.result.current.toggleChecked(1); });
    expect(h.result.current.items[0].checked).toBe(true);
    api.updateShoppingItem.mockRejectedValueOnce({ isAxiosError: true, response: { status: 404 } });
    await focus();
    await waitFor(() => expect(h.result.current.pending).toBe(0));
    expect(api.updateShoppingItem).toHaveBeenLastCalledWith(1, { checked: true });
    expect(h.result.current.dropped).toBe(0);
  });

  it('sends changes saved in this browser last time once the signal is back', async () => {
    localStorage.setItem('pp-shop-queue:household', JSON.stringify([{ kind: 'add', cid: 'c1', data: { name: 'Eggs' } }]));
    api.addShoppingItem.mockRejectedValueOnce(noAnswer()); // first try at load: still no signal
    const h = await mount();
    await waitFor(() => expect(h.result.current.pending).toBe(1));
    api.addShoppingItem.mockResolvedValue({ id: 9, name: 'Eggs', quantity: 1, checked: false, client_id: 'c1' });
    await focus();
    await waitFor(() => expect(h.result.current.pending).toBe(0));
    expect(api.addShoppingItem).toHaveBeenLastCalledWith({ name: 'Eggs', client_id: 'c1' });
    expect(localStorage.getItem('pp-shop-queue:household')).toBeNull();
  });

  it('a change made while an earlier one is on its way is kept, and sent after it', async () => {
    const h = await mount();
    api.updateShoppingItem.mockRejectedValueOnce(noAnswer());
    await act(async () => { await h.result.current.toggleChecked(1); }); // queued: ticked
    let answer!: () => void;
    api.updateShoppingItem.mockImplementationOnce((id: number, u: Partial<ShoppingItem>) =>
      new Promise(r => { answer = () => r({ ...milk(), ...u }); }));
    await focus(); // the tick goes out and waits for its answer
    await waitFor(() => expect(api.updateShoppingItem).toHaveBeenCalledTimes(2));
    await act(async () => { await h.result.current.toggleChecked(1); }); // untick while the tick is on its way
    api.updateShoppingItem.mockImplementation(async (id: number, u: Partial<ShoppingItem>) => ({ ...milk(), ...u }));
    await act(async () => { answer(); });
    await waitFor(() => expect(h.result.current.pending).toBe(0));
    expect(api.updateShoppingItem).toHaveBeenLastCalledWith(1, { checked: false });
  });

  it('a queued add removed during its undo, which reaches the server meanwhile, is deleted by its real id', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const h = await mount();
    api.addShoppingItem.mockRejectedValueOnce(noAnswer());
    let cid = '';
    await act(async () => { cid = String((await h.result.current.addItem({ name: 'Eggs' })).id); });
    act(() => { h.result.current.deleteItem(cid); });
    api.addShoppingItem.mockImplementation(async (d: Partial<ShoppingItem>) => ({ id: 7, name: 'Eggs', quantity: 1, checked: false, client_id: d.client_id }));
    api.deleteShoppingItem.mockResolvedValue(undefined);
    await focus(); // the add lands as row 7 while the undo is still open
    await waitFor(() => expect(api.addShoppingItem).toHaveBeenCalledTimes(2));
    expect(h.result.current.items.some(i => i.name === 'Eggs')).toBe(false); // still hidden
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    await waitFor(() => expect(api.deleteShoppingItem).toHaveBeenCalledWith(7));
  });

  it('a refused add takes the changes queued behind it along', async () => {
    const h = await mount();
    api.addShoppingItem.mockRejectedValueOnce(noAnswer());
    let cid = '';
    await act(async () => { cid = String((await h.result.current.addItem({ name: 'Eggs' })).id); });
    await act(async () => { await h.result.current.updateItem(cid, { quantity: 3 }); }); // folds into the waiting add
    let refuse!: () => void;
    api.addShoppingItem.mockImplementationOnce(() => new Promise((_, rej) => { refuse = () => rej({ isAxiosError: true, response: { status: 422 } }); }));
    await focus();
    await waitFor(() => expect(api.addShoppingItem).toHaveBeenCalledTimes(2));
    await act(async () => { await h.result.current.toggleChecked(cid); }); // queued behind the add on its way
    await act(async () => { refuse(); });
    await waitFor(() => expect(h.result.current.pending).toBe(0));
    expect(api.updateShoppingItem).not.toHaveBeenCalled();
    expect(h.result.current.dropped).toBe(1);
  });

  it('a 401 keeps the queue for later', async () => {
    const h = await mount();
    api.updateShoppingItem.mockRejectedValueOnce(noAnswer());
    await act(async () => { await h.result.current.toggleChecked(1); });
    api.updateShoppingItem.mockRejectedValueOnce({ isAxiosError: true, response: { status: 401 } });
    await focus();
    await waitFor(() => expect(api.updateShoppingItem).toHaveBeenCalledTimes(2));
    expect(h.result.current.pending).toBe(1);
  });

  it('a change made offline is saved in this browser', async () => {
    const h = await mount();
    api.addShoppingItem.mockRejectedValueOnce(noAnswer());
    await act(async () => { await h.result.current.addItem({ name: 'Eggs' }); });
    expect(JSON.parse(localStorage.getItem('pp-shop-queue:household')!)).toHaveLength(1);
  });

  it('gives up on a change the server keeps failing, and says so', async () => {
    const h = await mount();
    api.updateShoppingItem.mockRejectedValueOnce(noAnswer());
    await act(async () => { await h.result.current.toggleChecked(1); });
    api.updateShoppingItem.mockRejectedValue({ isAxiosError: true, response: { status: 500 } });
    for (let i = 0; i < 10; i++) await focus();
    await waitFor(() => expect(h.result.current.pending).toBe(0));
    expect(api.updateShoppingItem).toHaveBeenCalledTimes(11);
    expect(h.result.current.dropped).toBe(1);
  });
});
