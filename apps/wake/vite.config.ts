import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Servi sous /wake/ derrière le gateway Sparks, qui retire le préfixe ; en production, le serveur Hono sert le front à la racine.
export default defineConfig({
  root: 'web',
  base: '/wake/',
  plugins: [react()],
  server: {
    port: 5175,
    strictPort: true,
    proxy: {
      '/wake/api/wake': { target: 'http://localhost:3003', rewrite: (path) => path.replace(/^\/wake/, '') },
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
