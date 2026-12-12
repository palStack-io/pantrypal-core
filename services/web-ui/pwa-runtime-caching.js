// Service worker runtime routes (Workbox), used by vite.config.js.
//
// Workbox tests a RegExp urlPattern against the FULL request URL
// (https://host/api/items), so a pattern anchored at "/api/" never matches.
// These matchers look at url.pathname instead.
//
// Each matcher is serialized into the generated sw.js on its own, so it must
// not reference anything outside its own body.
//
// Every background-sync queue needs its own name: Workbox keeps one Queue per
// name, and a second route with the same name fails to register.

const MUTATION_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];
const RETENTION_MINUTES = 24 * 60; // keep queued changes for 24 hours

export const apiGetRoute = {
  // Signed-in identity (auth, profile) is never served from a cache.
  urlPattern: ({ url }) =>
    url.pathname.startsWith('/api/') &&
    !url.pathname.startsWith('/api/auth/') &&
    !url.pathname.startsWith('/api/users/'),
  method: 'GET',
  handler: 'NetworkFirst',
  options: {
    cacheName: 'api-get-cache',
    expiration: { maxEntries: 100, maxAgeSeconds: 300 },
    networkTimeoutSeconds: 5,
  },
};

// Changes to items and the shopping list made while offline are queued and
// sent again when the browser is back online.
export const mutationRoutes = MUTATION_METHODS.map((method) => ({
  urlPattern: ({ url }) => /^\/api\/(items|shopping-list)(\/.*)?$/.test(url.pathname),
  method,
  handler: 'NetworkOnly',
  options: {
    backgroundSync: {
      name: `mutations-${method.toLowerCase()}-queue`,
      options: { maxRetentionTime: RETENTION_MINUTES },
    },
  },
}));

export const runtimeCaching = [apiGetRoute, ...mutationRoutes];
