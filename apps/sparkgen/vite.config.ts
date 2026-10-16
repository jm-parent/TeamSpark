import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// En dev, Vite proxifie l'API SparkGen (port 3002, voir server/index.mjs) ; en production, le serveur sert le front.
export default defineConfig({
  root: 'web',
  plugins: [react()],
  server: { port: 5174, strictPort: true, proxy: { '/api/sparkgen': 'http://localhost:3002', '/auth': 'http://localhost:3002' } },
  build: { outDir: 'dist', emptyOutDir: true },
});
