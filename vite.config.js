import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// In development, serve the Vercel functions in /api from the Vite dev server,
// so `npm run dev` works with the online copy without the Vercel CLI.
function devApi() {
  return {
    name: 'shruti-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = new URL(req.url, 'http://local').pathname
        const m = path.match(/^\/api\/([a-z]+)\/?$/)
        if (!m) return next()
        try {
          const mod = await server.ssrLoadModule(`/api/${m[1]}.js`)
          await mod.default(req, res)
        } catch (err) {
          res.statusCode = err?.code === 'ERR_LOAD_URL' ? 404 : 500
          res.end(JSON.stringify({ error: 'dev-api', message: String(err?.message || err) }))
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // Server-only secrets for the dev API (Vercel provides these itself in production).
  // They are NOT exposed to the browser: only VITE_* variables are.
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of ['DATABASE_URL', 'GEMINI_API_KEY', 'GEMINI_MODEL', 'GEMINI_TTS_MODEL']) if (env[key] && !process.env[key]) process.env[key] = env[key]
  // SHRUTI_OFFLINE_TEST=1: run without the online library, so tests can't reach real books
  if (process.env.SHRUTI_OFFLINE_TEST) delete process.env.DATABASE_URL

  return {
  plugins: [
    react(),
    devApi(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'icon.svg'],
      manifest: {
        name: 'Shruti',
        short_name: 'Shruti',
        description: 'Turn photos of books into digital books you can read and listen to.',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // the PDF reader's worker is large
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//], // the API must always reach the server
        runtimeCaching: [
          {
            // Google Fonts, so the app looks the same offline
            urlPattern: ({ url }) => url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'fonts',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // Tesseract worker, wasm core and English language data, so OCR works offline after first use
            urlPattern: ({ url }) =>
              url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'tessdata.projectnaptha.com',
            handler: 'CacheFirst',
            options: {
              cacheName: 'ocr-assets',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
  }
})
