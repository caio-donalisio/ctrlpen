import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'

// `@wasm` points at the wasm-pack output (crate/pkg). The `.wasm` itself is loaded
// at runtime via a `?url` import + `init()`, so no extra wasm plugin is needed.
export default defineConfig({
  // Relative, so one build runs from the print helper's root and from a folder of a website.
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Generate the full favicon / app-icon set from one source SVG and inject the head links.
      pwaAssets: { image: 'public/logo.svg' },
      manifest: {
        name: 'CtrlPen',
        short_name: 'CtrlPen',
        description:
          'Print to a pen plotter from any Windows app, or draw your own pages: text, photos and SVG, sent live over USB or saved as G-code.',
        theme_color: '#000080',
        background_color: '#c0c0c0',
        display: 'standalone',
        start_url: './',
      },
      workbox: {
        // Precache the app shell so it boots offline.
        globPatterns: ['**/*.{js,css,html,svg,woff2,wasm,kgz}'],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@wasm': path.resolve(__dirname, 'crate/pkg'),
    },
  },
  // Dev server reachable from a phone on the LAN: bind every interface, and let Vite's host check
  // (which otherwise admits only localhost) accept this machine's mDNS name (`<host>.local`).
  server: {
    host: true,
    allowedHosts: ['.local'],
  },
})
