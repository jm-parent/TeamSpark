import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// Point d'entrée de dev (localhost:5170) : reproduit le gateway de production en relayant /studio, /gen et /wake vers leurs Vite.
// En production, le serveur Hono (server/index.mjs) sert ce front et proxifie les deux apps.
export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5170,
    strictPort: true,
    proxy: {
      '/auth': 'http://localhost:3000',
      '/api/sparks': 'http://localhost:3000',
      '/ext': 'http://localhost:3001',
      '/studio': { target: 'http://localhost:5173', ws: true },
      '/gen': { target: 'http://localhost:5174', ws: true },
      '/wake': { target: 'http://localhost:5175', ws: true },
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
