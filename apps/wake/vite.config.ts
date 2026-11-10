import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// Servi sous /wake/ derrière le gateway Sparks, qui retire le préfixe ; en production, le serveur Hono sert le front à la racine.
// Tailwind génère les classes utilitaires des composants react-bits (web/src/bits).
export default defineConfig({
  root: 'web',
  base: '/wake/',
  define: {
    __APP_VERSION__: JSON.stringify(process.env.GIT_SHA?.slice(0, 7) || 'dev'),
  },
  plugins: [react(), tailwindcss()],
  server: {
    port: 5175,
    strictPort: true,
    proxy: {
      '/wake/api/wake': { target: 'http://localhost:3003', rewrite: (path) => path.replace(/^\/wake/, '') },
      // Session et identité : gateway Sparks en local (même rôle qu'en StoryBoard).
      '/auth': 'http://localhost:3000',
      '/api/sparks': 'http://localhost:3000',
    },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
