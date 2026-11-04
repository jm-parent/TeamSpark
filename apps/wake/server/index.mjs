// Point d'entrée Wake : API Hono et, en production, le front compilé dans web/dist.
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync } from 'node:fs';
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.mjs';

const PORT = Number(process.env.WAKE_PORT ?? 3003);
const distDir = fileURLToPath(new URL('../web/dist', import.meta.url));

const app = createApp();

if (existsSync(distDir)) {
  const root = relative(process.cwd(), distDir) || '.';
  app.use('/*', serveStatic({ root }));
  app.get('*', serveStatic({ root, path: 'index.html' }));
}

serve({ fetch: app.fetch, port: PORT }, () => {
  console.log(`Spark Wake sur http://localhost:${PORT}`);
});
