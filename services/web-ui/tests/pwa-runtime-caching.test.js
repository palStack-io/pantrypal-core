// Run with: npm test  (node --test, no extra dependencies)
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { runtimeCaching, apiGetRoute, mutationRoutes } from '../pwa-runtime-caching.js';

const at = (path) => ({ url: new URL(path, 'https://pantry.example.com') });

test('background-sync queue names are unique', () => {
  const names = runtimeCaching
    .map((r) => r.options?.backgroundSync?.name)
    .filter(Boolean);
  assert.equal(names.length, 4);
  assert.equal(new Set(names).size, names.length);
});

test('one mutation route per write method', () => {
  assert.deepEqual(
    mutationRoutes.map((r) => r.method).sort(),
    ['DELETE', 'PATCH', 'POST', 'PUT'],
  );
});

test('mutation routes match the paths the app writes to', () => {
  const paths = [
    '/api/items/manual',
    '/api/items/42',
    '/api/shopping-list',
    '/api/shopping-list/7',
    '/api/shopping-list/clear-checked',
  ];
  for (const route of mutationRoutes) {
    for (const p of paths) assert.ok(route.urlPattern(at(p)), `${route.method} ${p}`);
  }
});

test('mutation routes leave other API calls alone', () => {
  for (const route of mutationRoutes) {
    for (const p of ['/api/auth/login', '/api/recipes/1', '/api/itemsx', '/']) {
      assert.ok(!route.urlPattern(at(p)), `${route.method} ${p}`);
    }
  }
});

test('GET cache covers data reads but never auth or profile', () => {
  assert.ok(apiGetRoute.urlPattern(at('/api/items?limit=50')));
  assert.ok(apiGetRoute.urlPattern(at('/api/shopping-list')));
  assert.ok(!apiGetRoute.urlPattern(at('/api/auth/me')));
  assert.ok(!apiGetRoute.urlPattern(at('/api/users/me')));
  assert.ok(!apiGetRoute.urlPattern(at('/index.html')));
});

test('matchers are self-contained so they survive serialization into sw.js', () => {
  for (const route of runtimeCaching) {
    // Rebuild the function from its source, as the service worker build does.
    const copy = new Function(`return (${route.urlPattern.toString()})`)();
    assert.equal(copy(at('/api/items/1')), route.urlPattern(at('/api/items/1')));
  }
});
