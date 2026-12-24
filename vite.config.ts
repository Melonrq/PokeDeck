import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath } from 'node:url'

const plik = (p: string) => fileURLToPath(new URL(p, import.meta.url))

export default defineConfig({
  base: '/PokeDeck/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['ikony/apple-touch-icon.png'],
      manifest: {
        name: 'PokeDeck',
        short_name: 'PokeDeck',
        description: 'Czy złożę ten deck?',
        lang: 'pl',
        display: 'standalone',
        start_url: '/PokeDeck/',
        scope: '/PokeDeck/',
        background_color: '#f5f2ea',
        theme_color: '#f5f2ea',
        icons: [
          { src: 'ikony/ikona-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'ikony/ikona-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'ikony/ikona-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,json,webmanifest}'],
        globIgnores: ['ort/**', 'ort118/**', 'modele/**', 'dane/decki.json', 'dane/ranking.json'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallbackDenylist: [/diagnostyka/],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /\/PokeDeck\/(ort|ort118|modele)\//.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'silnik' },
          },
          {
            urlPattern: ({ url }) => /\/PokeDeck\/dane\/(decki|ranking)\.json$/.test(url.pathname),
            handler: 'NetworkFirst',
            options: { cacheName: 'ranking', networkTimeoutSeconds: 4 },
          },
          {
            urlPattern: ({ url }) => url.hostname.endsWith('digitaloceanspaces.com'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'obrazki',
              expiration: { maxEntries: 800, maxAgeSeconds: 60 * 60 * 24 * 60 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: { input: { app: plik('./index.html'), diagnostyka: plik('./diagnostyka.html') } },
  },
  test: { environment: 'node' },
} as Parameters<typeof defineConfig>[0])
