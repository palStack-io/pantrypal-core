import { afterEach, describe, expect, it, vi } from 'vitest';

// Every item write tells the side nav and the top bar to refresh their counts.
vi.mock('axios', () => {
  const instance = {
    post: vi.fn().mockResolvedValue({ data: { id: 1 } }),
    put: vi.fn().mockResolvedValue({ data: { id: 1 } }),
    delete: vi.fn().mockResolvedValue({ data: {} }),
    interceptors: { response: { use: vi.fn() } },
  };
  return { default: { create: vi.fn(() => instance) } };
});

import { addItemManual, updateItem, deleteItem, ITEMS_CHANGED_EVENT } from '../api';

describe('item writes', () => {
  afterEach(() => vi.restoreAllMocks());

  it('add, update and delete each fire the items-changed event', async () => {
    const seen: string[] = [];
    const on = () => seen.push('changed');
    window.addEventListener(ITEMS_CHANGED_EVENT, on);
    await addItemManual({ name: 'Milk' });
    await updateItem(1, { quantity: 2 });
    await deleteItem(1);
    window.removeEventListener(ITEMS_CHANGED_EVENT, on);
    expect(seen).toHaveLength(3);
  });
});
