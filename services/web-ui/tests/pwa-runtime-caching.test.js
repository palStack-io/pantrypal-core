// Run with: npm test  (node --test, no extra dependencies)
import { test } from 'node:test';
import assert from 'node:assert/strict';

const ORIGIN = 'https://pantry.example.com';
// The matchers run inside the service worker, where `self` is the worker scope.
globalThis.self = { location: { origin: ORIGIN } };

const {
  runtimeCaching,
  apiGetRoute,
  mutationRoutes,
  storableResponsePlugin,
  dropCredentialHeadersPlugin,
  API_CACHE_NAME,
} = await import('../pwa-runtime-caching.js');

const at = (path, origin = ORIGIN) => ({ url: new URL(path, origin) });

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
  ];
  for (const route of mutationRoutes) {
    for (const p of paths) assert.ok(route.urlPattern(at(p)), `${route.method} ${p}`);
  }
});

test('shopping list writes are left to the page\'s own queue (shopSync), never sent twice', () => {
  for (const route of mutationRoutes) {
    for (const p of ['/api/shopping-list', '/api/shopping-list/7', '/api/shopping-list/clear-checked', '/api/shopping-stores/1']) {
      assert.ok(!route.urlPattern(at(p)), `${route.method} ${p}`);
    }
  }
});

test('mutation routes leave other API calls and other origins alone', () => {
  for (const route of mutationRoutes) {
    for (const p of ['/api/auth/login', '/api/recipes/1', '/api/itemsx', '/']) {
      assert.ok(!route.urlPattern(at(p)), `${route.method} ${p}`);
    }
    assert.ok(!route.urlPattern(at('/api/items/1', 'https://other.example.com')));
  }
});

test('a fresh read skips the cache: the live list must know when the server did not answer', () => {
  const fresh = new Request(`${ORIGIN}/api/shopping-list`, { headers: { 'X-PP-Fresh': '1' } });
  assert.ok(!apiGetRoute.urlPattern({ url: new URL(fresh.url), request: fresh }));
  const plain = new Request(`${ORIGIN}/api/shopping-list`);
  assert.ok(apiGetRoute.urlPattern({ url: new URL(plain.url), request: plain }));
});

test('GET cache is an allow-list of pantry reads', () => {
  for (const p of [
    '/api/items',
    '/api/items?limit=50',
    '/api/items/3',
    '/api/shopping-list',
    '/api/locations',
    '/api/categories',
  ]) {
    assert.ok(apiGetRoute.urlPattern(at(p)), p);
  }
  for (const p of [
    '/api/auth/me',
    '/api/auth/keys',
    '/api/users/me',
    '/api/export/csv',
    '/api/admin/users',
    '/api/notifications/preferences',
    '/api/recipes/integration',
    '/api/category-overrides',
    '/api/items/3/extra',
    '/index.html',
  ]) {
    assert.ok(!apiGetRoute.urlPattern(at(p)), p);
  }
  assert.ok(!apiGetRoute.urlPattern(at('/api/items', 'https://other.example.com')));
  assert.equal(apiGetRoute.options.cacheName, API_CACHE_NAME);
});

test('only 200 responses without no-store are cached', async () => {
  const save = storableResponsePlugin.cacheWillUpdate;
  const ok = new Response('[]', { status: 200 });
  assert.equal(await save({ response: ok }), ok);
  assert.equal(await save({ response: new Response('', { status: 401 }) }), null);
  assert.equal(await save({ response: new Response('', { status: 500 }) }), null);
  const noStore = new Response('[]', { status: 200, headers: { 'Cache-Control': 'no-store' } });
  assert.equal(await save({ response: noStore }), null);
});

test('queued writes carry no Authorization or X-API-Key header', async () => {
  const request = new Request(`${ORIGIN}/api/shopping-list`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer t',
      'X-API-Key': 'k',
      'Content-Type': 'application/json',
    },
    body: '{"name":"milk"}',
  });
  const out = await dropCredentialHeadersPlugin.requestWillFetch({ request });
  assert.equal(out.headers.get('Authorization'), null);
  assert.equal(out.headers.get('X-API-Key'), null);
  assert.equal(out.headers.get('Content-Type'), 'application/json');
  assert.equal(out.method, 'POST');
  assert.equal(await out.text(), '{"name":"milk"}');
  // Mutation routes run this plugin before the background-sync plugin stores the request.
  for (const route of mutationRoutes) {
    assert.deepEqual(route.options.plugins, [dropCredentialHeadersPlugin]);
    assert.ok(Object.keys(route.options).indexOf('plugins') < Object.keys(route.options).indexOf('backgroundSync'));
  }
});

test('matchers and plugins are self-contained so they survive serialization into sw.js', async () => {
  for (const route of runtimeCaching) {
    // Rebuild each function from its source, as the service worker build does.
    const copy = new Function(`return (${route.urlPattern.toString()})`)();
    assert.equal(copy(at('/api/items/1')), route.urlPattern(at('/api/items/1')));
  }
  const save = new Function(`return (${storableResponsePlugin.cacheWillUpdate.toString()})`)();
  assert.equal(await save({ response: new Response('', { status: 404 }) }), null);
  const strip = new Function(`return (${dropCredentialHeadersPlugin.requestWillFetch.toString()})`)();
  const out = await strip({ request: new Request(`${ORIGIN}/api/items/1`, { method: 'DELETE', headers: { Authorization: 'Bearer t' } }) });
  assert.equal(out.headers.get('Authorization'), null);
});
