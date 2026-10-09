import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Le front est servi par le serveur Hono en production ; en dev, Vite proxifie l'API et l'OAuth.
export default defineConfig({
  root: 'web',
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(process.env.GIT_SHA?.slice(0, 7) || 'dev') },
  server: { proxy: { '/api': 'http://localhost:3001', '/auth': 'http://localhost:3001', '/ext': 'http://localhost:3001' } },
  build: { outDir: 'dist', emptyOutDir: true },
});
