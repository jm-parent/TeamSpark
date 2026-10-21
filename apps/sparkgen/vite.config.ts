import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// Servi sous /gen/ derrière le gateway Sparks, qui retire le préfixe ; en production, le serveur Hono sert le front à la racine.
// En dev, le point d'entrée est le Vite de l'app `sparks` (localhost:5170) qui relaie /gen ici.
export default defineConfig({
  root: 'web',
  base: '/gen/',
  plugins: [react(), tailwindcss()],
  define: { __APP_VERSION__: JSON.stringify(process.env.GIT_SHA?.slice(0, 7) || 'dev') },
  server: {
    port: 5174,
    strictPort: true,
    proxy: {
      '/gen/api/sparkgen': { target: 'http://localhost:3002', rewrite: (path) => path.replace(/^\/gen/, '') },
      '/auth': 'http://localhost:3000',
      '/api/sparks': 'http://localhost:3000',
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
