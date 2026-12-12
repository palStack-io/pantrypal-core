// Run with: npm test (Node 22.18+ runs the .ts module directly)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { clearOfflineData, API_CACHE_NAME } from '../src/offlineData.ts';
import { API_CACHE_NAME as SW_CACHE_NAME } from '../pwa-runtime-caching.js';

// A minimal IndexedDB stand-in: one database with one store of queued requests.
function fakeIndexedDB({ exists = true, withStore = true } = {}) {
  const state = { cleared: false, closed: false, created: false };
  const factory = {
    open(name) {
      state.openedName = name;
      const req = {};
      setTimeout(() => {
        if (!exists) {
          state.created = true;
          req.transaction = { abort: () => { state.created = false; setTimeout(() => req.onerror?.()); } };
          req.onupgradeneeded?.();
          return;
        }
        req.result = {
          objectStoreNames: { contains: (n) => withStore && n === 'requests' },
          close: () => { state.closed = true; },
          transaction: (store, mode) => {
            assert.equal(store, 'requests');
            assert.equal(mode, 'readwrite');
            const tx = { objectStore: () => ({ clear: () => { state.cleared = true; setTimeout(() => tx.oncomplete?.()); } }) };
            return tx;
          },
        };
        req.onsuccess?.();
      });
      return req;
    },
  };
  return { factory, state };
}

function fakeCaches() {
  const deleted = [];
  return { deleted, caches: { delete: async (n) => { deleted.push(n); return true; } } };
}

test('the app clears the same cache the service worker fills', () => {
  assert.equal(API_CACHE_NAME, SW_CACHE_NAME);
});

test('clearOfflineData deletes the API cache and empties the queue store', async () => {
  const { caches, deleted } = fakeCaches();
  const { factory, state } = fakeIndexedDB();
  await clearOfflineData({ caches, indexedDB: factory });
  assert.deepEqual(deleted, [API_CACHE_NAME]);
  assert.equal(state.openedName, 'workbox-background-sync');
  assert.ok(state.cleared);
  assert.ok(state.closed);
});

test('clearOfflineData does not create the queue database when there is none', async () => {
  const { caches } = fakeCaches();
  const { factory, state } = fakeIndexedDB({ exists: false });
  await clearOfflineData({ caches, indexedDB: factory });
  assert.equal(state.created, false);
  assert.equal(state.cleared, false);
});

test('clearOfflineData copes with a database without the store and with no browser APIs', async () => {
  const { factory, state } = fakeIndexedDB({ withStore: false });
  await clearOfflineData({ indexedDB: factory });
  assert.equal(state.cleared, false);
  assert.ok(state.closed);
  await clearOfflineData({});
});
