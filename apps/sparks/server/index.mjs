import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { proxy } from 'hono/proxy';
import { requireSession } from '@sparks/auth';
import { mountOAuth } from './oauth.mjs';

// Chaque app est déployée à part ; le gateway ne fait que les exposer sous une même origine (cookie de session partagé).
export const targets = (env = process.env) => ({
  studio: env.STUDIO_URL ?? 'http://localhost:3001',
  gen: env.GEN_URL ?? 'http://localhost:3002',
});

export function createApp({ env = process.env, fetchImpl } = {}) {
  const app = new Hono();
  const upstream = targets(env);

  mountOAuth(app, { fetchImpl });

  app.get('/healthz', (c) => c.text('ok'));

  app.get('/api/sparks/me', requireSession, (c) => {
    const { login, name } = c.get('user');
    return c.json({ login, name });
  });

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

  app.all('/gen', (c) => c.redirect('/gen/'));
  app.all('/gen/*', forward(upstream.gen, (p) => p.slice('/gen'.length) || '/'));

  // Studio vivait sous /studio : les anciens liens et favoris suivent vers la racine (308 : la méthode est conservée).
  const legacyStudio = (c) => {
    const url = new URL(c.req.url);
    return c.redirect(`${url.pathname.slice('/studio'.length) || '/'}${url.search}`, 308);
  };
  app.all('/studio', legacyStudio);
  app.all('/studio/*', legacyStudio);

  // Studio est l'accueil : tout ce que le gateway ne porte pas lui revient, sans retrait de préfixe (dont /ext, les dépôts de l'extension de visite guidée).
  app.all('*', forward(upstream.studio, (p) => p));
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? process.env.SPARKS_PORT ?? 3000);
  serve({ fetch: createApp().fetch, port }, () => console.log(`Sparks : http://localhost:${port}`));
}
