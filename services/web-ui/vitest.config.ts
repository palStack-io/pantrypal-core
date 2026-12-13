import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Separate from vite.config.js so VitePWA/workbox never runs during tests and
// the production build config stays untouched. Vitest does not merge
// vite.config when a vitest config exists, so plugins are re-declared here.
// tests/*.test.js are plain `node --test` files (the offline queue and the
// service worker caching rules); vitest runs only src/.
// Node 25+ has its own (empty) localStorage global that hides jsdom's; turn it off in the test workers.
const webstorageOff = process.allowedNodeEnvironmentFlags.has('--experimental-webstorage')
  ? ['--no-experimental-webstorage']
  : [];

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    execArgv: webstorageOff,
  },
});
