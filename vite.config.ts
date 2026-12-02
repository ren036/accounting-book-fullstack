import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import packageJson from './package.json'

export default defineConfig(({ mode }) => ({
  server: {
    proxy: { '/api': 'http://127.0.0.1:3000' }
  },
  build: {
    outDir: mode === 'android' ? 'dist-android' : 'dist'
  },
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
    __APP_BUILD_TIME__: JSON.stringify(new Date().toISOString())
  },
  plugins: [
    react(),
    mode === 'android' && {
      name: 'android-viewport',
      // Let Capacitor place the WebView inside the system bars and display cutouts.
      transformIndexHtml: (html) => html.replace('viewport-fit=cover, ', '')
    },
    VitePWA({
      disable: mode === 'android',
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      workbox: mode === 'cloud' ? {
        // Let navigations check the server for a new app shell on every visit.
        globIgnores: ['**/*.html'],
        navigateFallback: undefined,
        runtimeCaching: [{
          urlPattern: ({ request, sameOrigin, url }) => sameOrigin && request.mode === 'navigate' && !/^\/api(?:\/|$)/.test(url.pathname),
          handler: 'NetworkFirst',
          options: {
            cacheName: 'accounting-book-cloud-pages',
            cacheableResponse: { statuses: [200] },
            expiration: { maxEntries: 20, maxAgeSeconds: 7 * 24 * 60 * 60 },
          },
        }],
      } : { navigateFallbackDenylist: [/^\/api(?:\/|$)/] },
      manifest: {
        name: '记账本',
        short_name: '记账本',
        description: mode === 'cloud' ? '个人云端记账本' : '个人离线记账本',
        theme_color: '#111827',
        background_color: '#f5f6f8',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ]
}))
