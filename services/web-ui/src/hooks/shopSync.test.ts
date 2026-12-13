import { describe, it, expect, beforeEach } from 'vitest';
import { enqueue, resolveTemp, overlay, sameList, isNoAnswer, loadQueue, saveQueue, clearAllQueues, type Op } from './shopSync';
import type { ShoppingItem } from '../types';

const item = (id: number, name: string, checked = false): ShoppingItem => ({ id, name, checked, quantity: 1 });

describe('enqueue', () => {
  it('folds a change to a waiting add into the add', () => {
    let q: Op[] = enqueue([], { kind: 'add', cid: 'c1', data: { name: 'Eggs' } });
    q = enqueue(q, { kind: 'update', id: 'c1', changes: { checked: true } });
    expect(q).toEqual([{ kind: 'add', cid: 'c1', data: { name: 'Eggs', checked: true } }]);
  });
  it('drops a waiting add when it is removed before it was ever sent', () => {
    const q = enqueue(enqueue([], { kind: 'add', cid: 'c1', data: { name: 'Eggs' } }), { kind: 'delete', id: 'c1' });
    expect(q).toEqual([]);
  });
  it('queues behind an add already on its way instead of folding into it', () => {
    const q = enqueue([{ kind: 'add', cid: 'c1', data: { name: 'Eggs' }, sending: true }], { kind: 'update', id: 'c1', changes: { checked: true } });
    expect(q).toHaveLength(2);
    expect(resolveTemp(q, 'c1', 42)).toEqual([{ kind: 'update', id: 42, changes: { checked: true } }]);
  });
  it('merges two ticks of the same item into the last state', () => {
    let q = enqueue([], { kind: 'update', id: 5, changes: { checked: true } });
    q = enqueue(q, { kind: 'update', id: 5, changes: { checked: false } });
    expect(q).toEqual([{ kind: 'update', id: 5, changes: { checked: false } }]);
  });
  it('a delete replaces waiting changes to the same item', () => {
    let q = enqueue([], { kind: 'update', id: 5, changes: { checked: true } });
    q = enqueue(q, { kind: 'delete', id: 5 });
    expect(q).toEqual([{ kind: 'delete', id: 5 }]);
  });
});

describe('overlay', () => {
  const server = [item(2, 'Bread'), item(1, 'Milk')];
  it('shows a waiting add on top and its ticks', () => {
    const out = overlay(server, [{ kind: 'add', cid: 'c1', data: { name: 'Eggs', checked: true } }], new Set());
    expect(out.map(i => [i.id, i.name, i.checked])).toEqual([['c1', 'Eggs', true], [2, 'Bread', false], [1, 'Milk', false]]);
  });
  it('does not show an add twice once the server has it', () => {
    const landed = [{ ...item(9, 'Eggs'), client_id: 'c1' }, ...server];
    expect(overlay(landed, [{ kind: 'add', cid: 'c1', data: { name: 'Eggs' } }], new Set())).toHaveLength(3);
  });
  it('lays waiting changes over a fresher server list', () => {
    const out = overlay(server, [{ kind: 'update', id: 1, changes: { checked: true } }, { kind: 'delete', id: 2 }], new Set());
    expect(out).toEqual([{ ...item(1, 'Milk'), checked: true }]);
  });
  it('keeps an item hidden while its undo is open, whatever the server says', () => {
    expect(overlay(server, [], new Set([1])).map(i => i.id)).toEqual([2]);
  });
});

describe('helpers', () => {
  it('sameList compares content', () => {
    expect(sameList([item(1, 'Milk')], [item(1, 'Milk')])).toBe(true);
    expect(sameList([item(1, 'Milk')], [item(1, 'Milk', true)])).toBe(false);
  });
  it('isNoAnswer: no response is offline; an answer or a cancel is not', () => {
    expect(isNoAnswer({ isAxiosError: true, code: 'ERR_NETWORK' })).toBe(true);
    expect(isNoAnswer({ response: { status: 500 } })).toBe(false);
    expect(isNoAnswer({ code: 'ERR_CANCELED', name: 'CanceledError' })).toBe(false);
  });
});

describe('a change on its way', () => {
  it('is never folded into or dropped by a later change', () => {
    const sent: Op[] = [{ kind: 'update', id: 1, changes: { checked: true }, sending: true }];
    expect(enqueue(sent, { kind: 'update', id: 1, changes: { checked: false } })).toEqual([
      sent[0], { kind: 'update', id: 1, changes: { checked: false } }]);
    expect(enqueue(sent, { kind: 'delete', id: 1 })).toEqual([sent[0], { kind: 'delete', id: 1 }]);
  });
  it('is sent again after a reload', () => {
    saveQueue('k', [{ kind: 'update', id: 1, changes: { checked: true }, sending: true }]);
    expect(loadQueue('k')).toEqual([{ kind: 'update', id: 1, changes: { checked: true }, sending: false }]);
  });
});

describe('overlay after the server row arrived', () => {
  it('applies a change still naming the temporary id to the row with that client id', () => {
    const server: ShoppingItem[] = [{ id: 9, name: 'Eggs', quantity: 1, checked: false, client_id: 'c1' }];
    const ops: Op[] = [{ kind: 'add', cid: 'c1', data: { name: 'Eggs' } }, { kind: 'update', id: 'c1', changes: { checked: true } }];
    expect(overlay(server, ops, new Set())[0].checked).toBe(true);
    expect(overlay(server, [ops[0], { kind: 'delete', id: 'c1' }], new Set())).toEqual([]);
  });
});

describe('more corners', () => {
  it('a hidden server row whose add is still queued stays hidden', () => {
    const server: ShoppingItem[] = [{ id: 9, name: 'Eggs', quantity: 1, checked: false, client_id: 'c1' }];
    expect(overlay(server, [{ kind: 'add', cid: 'c1', data: { name: 'Eggs' } }], new Set([9]))).toEqual([]);
  });
  it('deleting a waiting add drops the changes queued behind it too', () => {
    const ops: Op[] = [{ kind: 'add', cid: 'c1', data: { name: 'Eggs' } }, { kind: 'update', id: 'c1', changes: { checked: true } }];
    expect(enqueue(ops, { kind: 'delete', id: 'c1' })).toEqual([]);
  });
});

describe('saved queue', () => {
  beforeEach(() => localStorage.clear());
  it('is kept per key, and an add that was on its way is sent again', () => {
    saveQueue('p1', [{ kind: 'add', cid: 'c1', data: { name: 'Eggs' }, sending: true }]);
    expect(loadQueue('p2')).toEqual([]);
    expect(loadQueue('p1')).toEqual([{ kind: 'add', cid: 'c1', data: { name: 'Eggs' }, sending: false }]);
  });
  it('an empty queue leaves nothing behind, and signing out clears every queue', () => {
    saveQueue('p1', [{ kind: 'delete', id: 3 }]);
    saveQueue('p2', [{ kind: 'delete', id: 4 }]);
    localStorage.setItem('other', 'x');
    saveQueue('p2', []);
    expect(localStorage.getItem('pp-shop-queue:p2')).toBeNull();
    clearAllQueues();
    expect(loadQueue('p1')).toEqual([]);
    expect(localStorage.getItem('other')).toBe('x');
  });
});
