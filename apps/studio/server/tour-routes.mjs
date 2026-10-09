import { readFileSync } from 'node:fs';
import { bodyLimit } from 'hono/body-limit';
import { TOUR_LIMITS, TourError, tourMarkdown } from './tour.mjs';
import { TourSessionError } from './tours.mjs';

const JOURNAL_MAX = 2_000_000;
const IMAGE = { png: 'image/png', jpg: 'image/jpeg' };
const limit = (maxSize) => bodyLimit({ maxSize, onError: (c) => c.json({ error: 'Envoi trop volumineux.' }, 413) });
const notFound = (c) => c.json({ error: 'Introuvable.' }, 404);

const fail = (c, e) => {
  if (e instanceof TourError) return c.json({ error: e.message }, 400);
  if (e instanceof TourSessionError) return c.json({ error: e.message }, e.status);
  throw e;
};

export function mountTourRoutes(app, store, { startTourAnalysis }) {
  // Compte connecté : la garde /api/* de mountAuth fournit c.get('user').
  app.post('/api/tours', limit(4_000), async (c) => {
    const { url } = (await c.req.json().catch(() => null)) ?? {};
    try {
      return c.json(store.create(c.get('user').id, url), 201);
    } catch (e) {
      return fail(c, e);
    }
  });

  app.get('/api/tours/:id', (c) => {
    const view = store.get(c.req.param('id'), c.get('user').id);
    return view ? c.json(view) : notFound(c);
  });

  app.delete('/api/tours/:id', (c) => (store.discard(c.req.param('id'), c.get('user').id) ? c.json({ ok: true }) : notFound(c)));

  app.get('/api/tours/:id/shots/:shot', (c) => {
    const file = store.shotFile(c.req.param('id'), c.get('user').id, c.req.param('shot'));
    if (!file) return notFound(c);
    return c.body(readFileSync(file.path), 200, {
      'Content-Type': IMAGE[file.ext],
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'", // une capture ne doit jamais exécuter de script
    });
  });

  // Une visite pas encore reçue n'a ni analyse ni document : 409, distinct de « introuvable ».
  const received = (c) => {
    const view = store.get(c.req.param('id'), c.get('user').id);
    return { view, error: !view ? notFound(c) : !view.tour ? c.json({ error: "La visite n'a pas encore été reçue." }, 409) : undefined };
  };

  app.post('/api/tours/:id/analyze', limit(4_000), async (c) => {
    const { view, error } = received(c);
    if (error) return error;
    const user = c.get('user');
    const input = store.analysisInput(view.id, user.id);
    const body = (await c.req.json().catch(() => null)) ?? {};
    const title = (typeof body.title === 'string' ? body.title.trim().slice(0, 80) : '') || new URL(view.target).hostname;
    try {
      return c.json({ id: await startTourAnalysis(user, { ...input, title }) }, 201);
    } catch (e) {
      return fail(c, e);
    }
  });

  // Les corrections de revue ne sont jamais stockées : le document est recalculé à chaque appel depuis la visite reçue.
  app.post('/api/tours/:id/markdown', limit(64_000), async (c) => {
    const { view, error } = received(c);
    if (error) return error;
    const b = (await c.req.json().catch(() => null)) ?? {};
    const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    return c.json({
      markdown: tourMarkdown(view.tour, {
        title: text(b.title, 200),
        context: text(b.context, 2000),
        interpretation: text(b.interpretation, 4000),
        labels: b.labels,
        removedSteps: b.removedSteps,
        maskedEvents: b.maskedEvents,
      }),
    });
  });

  // Extension : ni cookie ni compte, seulement le jeton de la session. Hors /api, donc hors de la garde par cookie.
  app.put('/ext/tours/:id', limit(TOUR_LIMITS.totalBytes + 3_000_000), async (c) => {
    const id = c.req.param('id');
    const token = /^Bearer ([\w-]{43})$/.exec(c.req.header('authorization') ?? '')?.[1];
    // Le jeton est vérifié avant de lire un corps qui peut peser 100 Mo.
    if (!token || !store.canReceive(id, token)) return c.json({ error: 'Session de visite invalide ou expirée.' }, 401);

    // ponytail: canReceive ne verrouille pas le jeton ; N envois simultanés coûtent N × ~100 Mo (titulaire du jeton seulement), ajouter un indicateur « en cours » si besoin.
    const form = await c.req.parseBody({ all: true }).catch(() => undefined);
    const raw = form?.journal;
    if (typeof raw !== 'string' || raw.length > JOURNAL_MAX) return c.json({ error: 'Journal manquant ou trop volumineux (2 Mo maximum).' }, 400);
    let journal;
    try {
      journal = JSON.parse(raw);
    } catch {
      return c.json({ error: 'Journal illisible.' }, 400);
    }

    const files = Object.create(null);
    for (const shot of Array.isArray(journal?.shots) ? journal.shots : []) {
      const f = typeof shot?.file === 'string' ? form[shot.file] : undefined;
      if (f instanceof File) files[shot.file] = Buffer.from(await f.arrayBuffer());
    }
    try {
      store.receive(id, token, journal, files);
      return c.json({ ok: true });
    } catch (e) {
      return fail(c, e);
    }
  });
}