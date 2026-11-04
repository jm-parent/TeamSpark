import { fileURLToPath } from 'node:url';
import { relative } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { proxy } from 'hono/proxy';
import { requireSession } from '@sparks/auth';
import { mountOAuth } from './oauth.mjs';

const WEB_DIST = fileURLToPath(new URL('../web/dist', import.meta.url));

// Chaque app est déployée à part ; le gateway ne fait que les exposer sous une même origine (cookie de session partagé).
export const targets = (env = process.env) => ({
  '/studio': env.STUDIO_URL ?? 'http://localhost:3001',
  '/gen': env.GEN_URL ?? 'http://localhost:3002',
  '/wake': env.WAKE_URL ?? 'http://localhost:3003',
});

export function createApp({ env = process.env, fetchImpl, serveFront = true } = {}) {
  const app = new Hono();
  const upstream = targets(env);

  mountOAuth(app, { fetchImpl });

  app.get('/healthz', (c) => c.text('ok'));

  // Le rôle d'administrateur est défini par Studio (STUDIO_ADMINS) : on le lui demande, sans bloquer l'entête s'il ne répond pas.
  const isAdmin = async (c) => {
    try {
      const res = await (fetchImpl ?? fetch)(new Request(`${upstream['/studio'].replace(/\/$/, '')}/api/me`, { headers: { cookie: c.req.header('cookie') ?? '' }, signal: AbortSignal.timeout(3000) }));
      return res.ok && (await res.json()).admin === true;
    } catch {
      return false;
    }
  };

  app.get('/api/sparks/me', requireSession, async (c) => {
    const { login, name } = c.get('user');
    return c.json({ login, name, admin: await isAdmin(c) });
  });

  // Gen : la page et son API sont ouvertes à tout compte connecté ; seules les statistiques restent réservées aux administrateurs (contrôle côté Gen).
  app.use('/gen', requireSession);
  app.use('/gen/*', requireSession);
  // Wake génère à partir du jeton GitHub du service : l'accès est réservé aux comptes connectés.
  app.use('/wake', requireSession);
  app.use('/wake/*', requireSession);

  // Le préfixe est retiré : Studio et Gen servent toujours depuis leur racine. Le cookie est transmis, chaque app vérifie elle-même la session.
  const forward = (base, path) => (c) => {
    const url = new URL(c.req.url);
    const target = `${base.replace(/\/$/, '')}${path(url.pathname)}${url.search}`;
    return proxy(target, {
      raw: c.req.raw,
      redirect: 'manual',
      customFetch: fetchImpl,
      headers: { ...c.req.header(), host: undefined, 'x-forwarded-host': c.req.header('host'), 'x-forwarded-proto': url.protocol.slice(0, -1) },
    });
  };

  for (const [prefix, base] of Object.entries(upstream)) {
    app.all(prefix, (c) => c.redirect(`${prefix}/`));
    app.all(`${prefix}/*`, forward(base, (p) => p.slice(prefix.length) || '/'));
  }
  // L'extension de visite guidée dépose ses captures sur /ext/tours/:id, à la racine de l'origine.
  app.all('/ext/*', forward(upstream['/studio'], (p) => p));

  if (serveFront) {
    app.use('/*', serveStatic({ root: relative(process.cwd(), WEB_DIST).replaceAll('\\', '/') || '.' }));
    app.get('*', serveStatic({ path: `${relative(process.cwd(), WEB_DIST).replaceAll('\\', '/')}/index.html` }));
  }
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? process.env.SPARKS_PORT ?? 3000);
  serve({ fetch: createApp().fetch, port }, () => console.log(`Sparks : http://localhost:${port}`));
}
