import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { runtimeCaching } from './pwa-runtime-caching.js'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['pantryPal.png', 'palstack.png'],
      manifest: {
        name: 'PantryPal',
        short_name: 'PantryPal',
        description: 'Smart pantry management',
        theme_color: '#d97706',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/pantryPal.png', sizes: '192x192', type: 'image/png' },
          { src: '/pantryPal.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // The 1,040 item pictures load as cards need them; precaching them all would fill the browser for nothing.
        globIgnores: ['pictures/**'],
        runtimeCaching,
      },
    }),
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://api-gateway:8000',
        changeOrigin: true,
        secure: false,
      }
    }
  }
})
