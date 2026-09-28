import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  // Where `/api` goes while developing. Defaults to the local API.
  // Override with web/.env.development.local: API_TARGET=http://127.0.0.1:4101
  const apiTarget = loadEnv(mode, '.', '').API_TARGET || 'http://127.0.0.1:4101';

  const apiProxy = {
    '/api': {
      target: apiTarget,
      changeOrigin: true,
    },
  };

  return {
    plugins: [
      react(),
      VitePWA({
        // injectManifest lets us own the service worker so it can handle `push`
        // and `notificationclick`, which the generateSW strategy cannot do.
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'autoUpdate',
        injectRegister: null,
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
        manifest: {
          name: 'Kartar Complaints',
          short_name: 'Complaints',
          description: 'Complaint handling for Kartar Valves Pvt Ltd',
          // `standalone` is mandatory: iOS only exposes the Push API to web apps
          // launched from the Home Screen in standalone mode.
          display: 'standalone',
          orientation: 'portrait',
          start_url: '/',
          scope: '/',
          background_color: '#0f172a',
          theme_color: '#0f172a',
          lang: 'en-IN',
          categories: ['business', 'productivity'],
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
      }),
    ],
    server: {
      port: 5174,
      proxy: apiProxy,
    },
    // `npm run preview` serves the real production build, which is the only way
    // to check the service worker and PWA install behaviour before deploying.
    preview: {
      port: 4174,
      proxy: apiProxy,
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
  };
});
