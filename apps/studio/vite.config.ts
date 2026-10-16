import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Servi à la racine derrière le gateway Sparks (qui porte /auth, /gen et /api/sparks et relaie le reste ici).
// En dev, le point d'entrée est ce Vite (localhost:5173) : il relaie l'API Studio, le gateway et Gen.
export default defineConfig({
  root: 'web',
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(process.env.GIT_SHA?.slice(0, 7) || 'dev') },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api/sparks': 'http://localhost:3000',
      '/api': 'http://localhost:3001',
      '/ext': 'http://localhost:3001',
      '/auth': 'http://localhost:3000',
      '/gen': { target: 'http://localhost:5174', ws: true },
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
