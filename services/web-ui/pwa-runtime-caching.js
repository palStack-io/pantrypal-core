// Service worker runtime routes (Workbox), used by vite.config.js.
//
// Workbox tests a RegExp urlPattern against the FULL request URL
// (https://host/api/items), so a pattern anchored at "/api/" never matches.
// These matchers look at url.pathname instead, and only at this origin.
//
// Every function here (matchers and plugin callbacks) is serialized into the
// generated sw.js on its own, so it must not reference anything outside its
// own body.
//
// Every background-sync queue needs its own name: Workbox keeps one Queue per
// name, and a second route with the same name fails to register.
//
// The web app clears the read cache and the queues on sign-out and on a 401
// (src/offlineData.ts).

const MUTATION_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];
const RETENTION_MINUTES = 24 * 60; // keep queued changes for 24 hours

export const API_CACHE_NAME = 'api-get-cache';

// Only successful responses the server allows to be stored are cached.
export const storableResponsePlugin = {
  cacheWillUpdate: async ({ response }) => {
    if (!response || response.status !== 200) return null;
    const cacheControl = response.headers.get('Cache-Control') || '';
    return /no-store/i.test(cacheControl) ? null : response;
  },
};

// Queued changes are stored without credentials: Authorization and X-API-Key
// are dropped before the request is sent, so the copy kept for a retry holds
// none. The browser's own session cookie signs the request, now and at replay;
// after sign-out there is no cookie, so a stale entry is refused.
export const dropCredentialHeadersPlugin = {
  requestWillFetch: async ({ request }) => {
    const headers = new Headers(request.headers);
    headers.delete('Authorization');
    headers.delete('X-API-Key');
    return new Request(request, { headers, credentials: 'same-origin' });
  },
};

// Reads the app needs to show the pantry offline: items, shopping list,
// locations and categories. Nothing else (profile, keys, exports, settings,
// integrations, admin) is ever cached. A read marked `X-PP-Fresh: 1` (the
// shopping list's live rereads and its "is the signal back?" check) skips
// this route: a copy from the cache would say the server answered when it
// did not.
// The header name is written out in the function: Workbox copies these
// functions into sw.js as text, where a constant from this file is undefined.
export const apiGetRoute = {
  urlPattern: ({ url, request }) =>
    url.origin === self.location.origin &&
    !(request && request.headers && request.headers.get('X-PP-Fresh') === '1') &&
    /^\/api\/(items|shopping-list|locations|categories)(\/[^/]+)?$/.test(url.pathname),
  method: 'GET',
  handler: 'NetworkFirst',
  options: {
    cacheName: API_CACHE_NAME,
    expiration: { maxEntries: 100, maxAgeSeconds: 300 },
    networkTimeoutSeconds: 5,
    plugins: [storableResponsePlugin],
  },
};

// Changes to items made while offline are queued and sent again when the
// browser is back online. The shopping list is left out on purpose: it has
// its own queue (src/hooks/shopSync.ts) that knows each change's end state
// and dedupes adds, and a replay from here as well would send them twice.
export const mutationRoutes = MUTATION_METHODS.map((method) => ({
  urlPattern: ({ url }) =>
    url.origin === self.location.origin &&
    /^\/api\/items(\/.*)?$/.test(url.pathname),
  method,
  handler: 'NetworkOnly',
  options: {
    // Runs before the background-sync plugin, which stores the request it sees.
    plugins: [dropCredentialHeadersPlugin],
    backgroundSync: {
      name: `mutations-${method.toLowerCase()}-queue`,
      options: { maxRetentionTime: RETENTION_MINUTES },
    },
  },
}));

export const runtimeCaching = [apiGetRoute, ...mutationRoutes];
