import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Servi sous /studio/ derrière le gateway Sparks, qui retire le préfixe : le serveur Hono sert toujours depuis sa racine.
// En dev, le point d'entrée est le Vite de l'app `sparks` (localhost:5170), qui relaie /studio ici et /ext vers l'API Studio.
const stripBase = (path: string) => path.replace(/^\/studio/, '');

export default defineConfig({
  root: 'web',
  base: '/studio/',
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(process.env.GIT_SHA?.slice(0, 7) || 'dev') },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/studio/api': { target: 'http://localhost:3001', rewrite: stripBase },
      '/auth': 'http://localhost:3000',
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
