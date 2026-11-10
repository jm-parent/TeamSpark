import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { bodyLimit } from 'hono/body-limit';
import { streamSSE } from 'hono/streaming';
import { requireSession } from '@sparks/auth';
import { FOUNDRY_TIER, FOUNDRY_TOKEN, authOptions, azureCredential, foundryEnabled, isFoundryToken } from './foundry.mjs';
import { blobStore, createAllowlist, memoryStore, parseLogins } from './allowlist.mjs';
import { LIMITS, parseBrief, writeWorkspace } from './brief.mjs';
import { DECK_LIMITS, DECK_STEPS, DeckError, extractDeck, prepareDeck } from './deck.mjs';
import { buildExtensionZip } from './extension.mjs';
import { RepoError, describeRepo, downloadRepo, extractCode, fetchRepo } from './repo.mjs';
import { improveFocus } from './improve.mjs';
import { listModels } from './models.mjs';
import { readQuota } from './quota.mjs';
import { adviseUser, cleanContext } from './sparky.mjs';
import { DEFAULT_TIER, ESTIMATE } from './pricing.mjs';
import { createJob, getJob, atAccountLimit, ACCOUNT_LIMIT_MESSAGE, hasJob, activeJobs, jobDir, newJobDir, publicView, adopt, forget, setArchiver, quotaReached } from './runner.mjs';
import { blobContainerStore, createHistory, fsStore } from './history.mjs';
import { CLIENT_IDS, FLOWS, createAchievements, idsForJob } from './achievements.mjs';
import { DEFAULT_VIDEO_ENGINE, VIDEO_ENGINES, availableVideoEngines } from './engines.mjs';
import { FeedbackError, createFeedback } from './feedback.mjs';
import { DraftError, createDrafts } from './drafts.mjs';
import { aggregate, createStats, toCsv } from './stats.mjs';
import { mountTourRoutes } from './tour-routes.mjs';
import { TOUR_STEPS, prepareTourAnalysis } from './tour-analysis.mjs';
import { TourSessionError, createTourStore } from './tours.mjs';

const WEB_DIST = fileURLToPath(new URL('../web/dist', import.meta.url));
const MIME = {
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

const app = new Hono();
// La connexion GitHub est faite par l'app `sparks` ; ici on ne lit que le cookie de session partagé.
app.use('/api/*', requireSession);

// Moteur choisi par l'utilisateur (cookie, sans état serveur). Foundry : le « jeton » devient un marqueur, toutes les routes en aval s'adaptent.
// Autorisés : les administrateurs (STUDIO_ADMINS) et la liste gérée sur /#/admin (blob), sans quoi personne.
const ENGINE_COOKIE = 'ts_engine';
const admins = new Set(parseLogins(process.env.STUDIO_ADMINS));
const isAdmin = (login) => admins.has(String(login).toLowerCase());
const allowlist = createAllowlist(
  process.env.FOUNDRY_ALLOWLIST_URL ? blobStore(process.env.FOUNDRY_ALLOWLIST_URL, azureCredential()) : memoryStore(parseLogins(process.env.FOUNDRY_ALLOWED_LOGINS)),
);
app.use('/api/*', async (c, next) => {
  const user = c.get('user');
  const foundry = foundryEnabled() && (isAdmin(user.login) || (await allowlist.has(user.login)));
  c.set('foundryAvailable', foundry);
  if (foundry && getCookie(c, ENGINE_COOKIE) === 'foundry') c.set('user', { ...user, token: FOUNDRY_TOKEN });
  await next();
});

app.get('/api/me', (c) => c.json({ login: c.get('user').login, name: c.get('user').name, foundry: c.get('foundryAvailable'), admin: isAdmin(c.get('user').login), engine: isFoundryToken(c.get('user').token) ? 'foundry' : 'copilot', videoEngines: availableVideoEngines() }));

app.get('/api/quota', async (c) => {
  const user = c.get('user');
  try {
    return c.json(await readQuota(user.id, user.token));
  } catch {
    return c.json({ error: 'Quota indisponible, réessayez.' }, 502);
  }
});

// Administration de la liste des comptes autorisés à utiliser Foundry.
const adminOnly = async (c, next) => (isAdmin(c.get('user').login) ? next() : c.json({ error: 'Réservé aux administrateurs.' }, 403));
const adminBody = bodyLimit({ maxSize: 500, onError: (c) => c.json({ error: 'Requête trop volumineuse.' }, 413) });
const adminAction = (fn) => async (c) => {
  try {
    return c.json({ logins: await fn(c) });
  } catch (e) {
    const invalid = e.message === 'Login GitHub invalide.';
    return c.json({ error: invalid ? e.message : 'Stockage de la liste indisponible.' }, invalid ? 400 : 502);
  }
};
app.get('/api/admin/foundry-users', adminOnly, adminAction(() => allowlist.list()));
app.post('/api/admin/foundry-users', adminOnly, adminBody, adminAction(async (c) => allowlist.add((await c.req.json().catch(() => ({}))).login)));
app.delete('/api/admin/foundry-users/:login', adminOnly, adminAction((c) => allowlist.remove(c.req.param('login'))));

// Historique des sessions (7 jours) et statistiques : blob Azure en production, disque en développement (non persistant sans STUDIO_HISTORY_URL).
const archiveStore = process.env.STUDIO_HISTORY_URL
  ? blobContainerStore(process.env.STUDIO_HISTORY_URL, azureCredential())
  : fsStore(process.env.STUDIO_HISTORY_DIR ?? join(tmpdir(), 'teamspark-history'));
const history = createHistory(archiveStore, { jobDir });
const draftStore = createDrafts(archiveStore);
const stats = createStats(archiveStore);
const achievements = createAchievements(archiveStore);
setArchiver(async (job) => {
  const zip = `${jobDir(job.id)}/result.zip`;
  // Une fois la session archivée, le brouillon dont elle est issue (même identifiant) n'a plus lieu d'être.
  const archived = history.save(job).then(() => job.kind !== 'analyze' && draftStore.remove(job.owner, job.id));
  const done = await Promise.allSettled([achievements.unlock(job.owner, idsForJob(job)), archived, stats.record(job, { zipBytes: existsSync(zip) ? statSync(zip).size : null })]);
  const failed = done.find((r) => r.status === 'rejected');
  if (failed) throw failed.reason;
});
const purgeArchives = () => Promise.all([history.purge(), draftStore.purge(), stats.purge()]).catch((e) => console.error("Purge de l'historique impossible :", e.message));
purgeArchives();
setInterval(purgeArchives, 3600_000).unref();

const guarded = (what, fn) => async (c) => {
  try {
    return await fn(c);
  } catch (e) {
    if (e instanceof DraftError) return c.json({ error: e.message }, e.status);
    return c.json({ error: `${what} indisponible, réessayez.` }, 502);
  }
};
const SESSION_ID = /^[\w-]{1,64}$/;

// Une session = brouillon, génération en cours ou archive ; un même identifiant n'apparaît qu'une fois (la génération prime sur le brouillon dont elle est issue).
app.get('/api/history', guarded('Historique', async (c) => {
  const owner = c.get('user').id;
  const [finished, drafts] = await Promise.all([history.list(owner), draftStore.list(owner)]);
  const live = activeJobs(owner);
  const seen = new Set([...live, ...finished].map((s) => s.id));
  const all = [...live, ...finished.map((s) => ({ ...s, updatedAt: s.createdAt })), ...drafts.filter((d) => !seen.has(d.id))];
  return c.json(all.sort((a, b) => b.updatedAt - a.updatedAt));
}));
app.delete('/api/history/:id', guarded('Historique', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  if (!SESSION_ID.test(id)) return c.json({ error: 'Introuvable.' }, 404);
  await Promise.all([history.remove(id, user.id), draftStore.remove(user.id, id)]);
  forget(id, user.id); // la copie restaurée sur disque disparaît aussi
  return c.json({ ok: true });
}));
app.patch('/api/history/:id', bodyLimit({ maxSize: 1_000, onError: (c) => c.json({ error: 'Titre trop long.' }, 413) }), guarded('Historique', async (c) => {
  const user = c.get('user');
  const id = c.req.param('id');
  if (!SESSION_ID.test(id)) return c.json({ error: 'Introuvable.' }, 404);
  const body = await c.req.json().catch(() => ({}));
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 80) return c.json({ error: 'Le titre doit faire de 1 à 80 caractères.' }, 400);
  if (activeJobs(user.id).some((j) => j.id === id)) return c.json({ error: 'Génération en cours : renommage impossible.' }, 409);
  // Archive et brouillon sont renommés s'ils existent (un identifiant peut être présent dans les deux le temps d'une archivage).
  const [archived, draft] = await Promise.all([history.rename(id, user.id, title), draftStore.rename(user.id, id, title)]);
  return archived || draft ? c.json({ ok: true, title }) : c.json({ error: 'Introuvable.' }, 404);
}));

// Succès : ceux d'une génération sont gagnés côté serveur (archiver) ; le navigateur ne peut déclarer que ceux de CLIENT_IDS.
app.get('/api/achievements', guarded('Succès', async (c) => c.json({ unlocked: await achievements.get(c.get('user').id) })));
app.post('/api/achievements/:id', guarded('Succès', async (c) => {
  const id = c.req.param('id');
  if (!CLIENT_IDS.includes(id)) return c.json({ error: 'Succès inconnu.' }, 400);
  return c.json({ fresh: (await achievements.unlock(c.get('user').id, [id])).length > 0 });
}));

// Signalements : envoyés par les utilisateurs (menu de Sparky), lus et supprimés par les administrateurs.
const feedback = createFeedback(archiveStore);
app.post('/api/feedback', bodyLimit({ maxSize: 8_000, onError: (c) => c.json({ error: 'Message trop volumineux.' }, 413) }), async (c) => {
  const user = c.get('user');
  try {
    await feedback.add(user.id, user.login, await c.req.json().catch(() => ({})));
    return c.json({ ok: true }, 201);
  } catch (e) {
    if (e instanceof FeedbackError) return c.json({ error: e.message }, e.status);
    return c.json({ error: 'Envoi impossible, réessayez.' }, 502);
  }
});
app.get('/api/admin/feedback', adminOnly, guarded('Signalements', async (c) => c.json(await feedback.list())));
app.delete('/api/admin/feedback/:id', adminOnly, guarded('Signalements', async (c) => {
  if (!SESSION_ID.test(c.req.param('id'))) return c.json({ error: 'Introuvable.' }, 404);
  await feedback.remove(c.req.param('id'));
  return c.json({ ok: true });
}));

// Brouillons : enregistrés au fil de la saisie par le formulaire (état, puis captures et logo), repris depuis l'historique.
const draftId = (c) => {
  const id = c.req.param('id');
  return SESSION_ID.test(id) ? id : undefined;
};
const notFound = (c) => c.json({ error: 'Introuvable.' }, 404);
app.put('/api/drafts/:id', bodyLimit({ maxSize: 700_000, onError: (c) => c.json({ error: 'Brouillon trop volumineux.' }, 413) }), guarded('Enregistrement du brouillon', async (c) => {
  const id = draftId(c);
  if (!id) return notFound(c);
  const body = await c.req.json().catch(() => ({}));
  return c.json(await draftStore.save(c.get('user').id, id, body));
}));
app.get('/api/drafts/:id', guarded('Brouillon', async (c) => {
  const id = draftId(c);
  const found = id && (await draftStore.get(c.get('user').id, id));
  return found ? c.json(found) : notFound(c);
}));
app.put('/api/drafts/:id/files/:name', bodyLimit({ maxSize: LIMITS.screenBytes + 100_000, onError: (c) => c.json({ error: 'Fichier trop volumineux.' }, 413) }), guarded('Enregistrement du brouillon', async (c) => {
  const id = draftId(c);
  if (!id) return notFound(c);
  await draftStore.putFile(c.get('user').id, id, c.req.param('name'), Buffer.from(await c.req.arrayBuffer()));
  return c.json({ ok: true });
}));
app.get('/api/drafts/:id/files/:name', guarded('Brouillon', async (c) => {
  const id = draftId(c);
  const file = id && (await draftStore.getFile(c.get('user').id, id, c.req.param('name')));
  if (!file) return notFound(c);
  return c.body(file.buf, 200, { 'Content-Type': file.type, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'" });
}));
app.delete('/api/drafts/:id/files/:name', guarded('Brouillon', async (c) => {
  const id = draftId(c);
  if (!id) return notFound(c);
  await draftStore.removeFile(c.get('user').id, id, c.req.param('name'));
  return c.json({ ok: true });
}));

// Une session archivée se rouvre comme un job en mémoire : on la restaure à la demande, puis les routes /api/jobs/:id/* s'appliquent telles quelles.
app.use('/api/jobs/:id/*', async (c, next) => {
  const id = c.req.param('id');
  const user = c.get('user');
  if (!getJob(id, user.id)) {
    try {
      const job = await history.restore(id, user.id);
      if (job) adopt(job);
    } catch (e) {
      console.error('Restauration de la session impossible :', e.message);
    }
  }
  await next();
});

const statsDays = (c) => Math.min(365, Math.max(1, Math.round(Number(c.req.query('days'))) || 30));
app.get('/api/admin/stats', adminOnly, guarded('Statistiques', async (c) => {
  const days = statsDays(c);
  const records = await stats.list({ days });
  return c.json({ days, total: records.length, estimate: ESTIMATE, ...aggregate(records, { kind: c.req.query('kind') === 'analyze' ? 'analyze' : 'video' }) });
}));
app.get('/api/admin/stats.csv', adminOnly, guarded('Statistiques', async (c) =>
  c.body(toCsv(await stats.list({ days: statsDays(c) })), 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': 'attachment; filename="teamspark-stats.csv"',
  }),
));
app.post('/api/engine', bodyLimit({ maxSize: 200, onError: (c) => c.json({ error: 'Requête trop volumineuse.' }, 413) }), async (c) => {
  const { engine } = await c.req.json().catch(() => ({}));
  if (engine === 'foundry' && !c.get('foundryAvailable')) return c.json({ error: "Le modèle de l'équipe n'est pas disponible pour ce compte." }, 403);
  setCookie(c, ENGINE_COOKIE, engine === 'foundry' ? 'foundry' : 'copilot', { httpOnly: true, sameSite: 'Lax', path: '/', secure: (process.env.PUBLIC_URL ?? '').startsWith('https://'), maxAge: 365 * 86400 });
  return c.json({ engine: engine === 'foundry' ? 'foundry' : 'copilot' });
});
app.get('/api/extension.zip', (c) => {
  try {
    const origin = new URL(process.env.PUBLIC_URL || c.req.url).origin;
    return c.body(buildExtensionZip(origin), 200, { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="teamspark-extension.zip"' });
  } catch (e) {
    return c.json({ error: e.message }, 503);
  }
});
const tours = createTourStore({ root: jobDir('tours') });
mountTourRoutes(app, tours, {
  // Même mécanique que /api/analyze-deck : un job « analyze » dont prepare() écrit visite.md et copie les captures.
  async startTourAnalysis(user, input) {
    if (atAccountLimit(user.id)) throw new TourSessionError(ACCOUNT_LIMIT_MESSAGE, 429);
    const id = randomUUID();
    try {
      const model = (await listModels(user.id, user.token)).some((m) => m.id === ANALYSIS_MODEL) ? ANALYSIS_MODEL : '';
      newJobDir(id);
      createJob({ id, owner: user.id, token: user.token, brief: { title: input.title, model }, kind: 'analyze', steps: TOUR_STEPS, prepare: () => prepareTourAnalysis(jobDir(id), input) });
      return id;
    } catch (e) {
      rmSync(jobDir(id), { recursive: true, force: true });
      throw e;
    }
  },
});
setInterval(() => tours.sweep(), 10 * 60_000).unref();

app.get('/api/models', async (c) => {
  const user = c.get('user');
  return c.json({
    models: await listModels(user.id, user.token),
    default: isFoundryToken(user.token) ? FOUNDRY_TIER : DEFAULT_TIER,
    estimate: ESTIMATE,
    engine: isFoundryToken(user.token) ? 'foundry' : 'copilot',
  });
});

const ANALYSIS_MODEL = 'claude-haiku-5.5'; // repli sur le modèle par défaut si le compte n'y a pas accès

// Une chaîne vide = modèle par défaut du serveur ; toute autre valeur doit figurer dans la liste autorisée.
// Avec Foundry, le palier est imposé : la valeur du client est ignorée.
async function pickModel(user, requested) {
  if (isFoundryToken(user.token)) return FOUNDRY_TIER;
  const id = String(requested ?? '').trim();
  if (id && !(await listModels(user.id, user.token)).some((m) => m.id === id)) throw new Error('Modèle non autorisé.');
  return id;
}

app.post('/api/repo', bodyLimit({ maxSize: 4_000, onError: (c) => c.json({ error: 'Requête trop volumineuse.' }, 413) }), async (c) => {
  const { url, token } = await c.req.json().catch(() => ({}));
  try {
    return c.json(describeRepo(await fetchRepo(url, token)));
  } catch (e) {
    return c.json({ error: e instanceof RepoError ? e.message : 'Impossible de lire le dépôt.' }, 400);
  }
});

// Télécharge le code du dépôt dans un dossier de job, puis lance l'agent qui l'analyse (résultat lu via /api/jobs/:id).
app.post('/api/analyze', bodyLimit({ maxSize: 4_000, onError: (c) => c.json({ error: 'Requête trop volumineuse.' }, 413) }), async (c) => {
  const user = c.get('user');
  if (atAccountLimit(user.id)) return c.json({ error: ACCOUNT_LIMIT_MESSAGE }, 429);
  const { url, token } = await c.req.json().catch(() => ({}));
  const id = randomUUID();
  try {
    const picked = (await listModels(user.id, user.token)).some((m) => m.id === ANALYSIS_MODEL) ? ANALYSIS_MODEL : '';
    const { name } = await downloadRepo(url, token, `${newJobDir(id)}/repo`);
    createJob({ id, owner: user.id, token: user.token, brief: { title: name, model: picked }, kind: 'analyze' });
    return c.json({ id }, 201);
  } catch (e) {
    rmSync(jobDir(id), { recursive: true, force: true });
    return c.json({ error: e instanceof RepoError || e.message === 'Modèle non autorisé.' ? e.message : "Impossible de lancer l'analyse." }, 400);
  }
});

const clip = (v, max) => String(v ?? '').trim().slice(0, max);

const FOLDER_ZIP_MAX = 25_000_000;

// Dossier local : le navigateur filtre et zippe, le serveur re-filtre (jamais confiance au client) puis lance le même job que pour un dépôt.
app.post(
  '/api/analyze-folder',
  bodyLimit({ maxSize: FOLDER_ZIP_MAX + 100_000, onError: (c) => c.json({ error: 'Dossier trop volumineux pour l’analyse.' }, 413) }),
  async (c) => {
    const user = c.get('user');
    if (atAccountLimit(user.id)) return c.json({ error: ACCOUNT_LIMIT_MESSAGE }, 429);
    const form = await c.req.parseBody().catch(() => ({}));
    const file = form.folder;
    if (!(file instanceof File) || !file.size || file.size > FOLDER_ZIP_MAX) return c.json({ error: 'Choisissez un dossier de code.' }, 400);
    const id = randomUUID();
    try {
      const model = (await listModels(user.id, user.token)).some((m) => m.id === ANALYSIS_MODEL) ? ANALYSIS_MODEL : '';
      extractCode(new Uint8Array(await file.arrayBuffer()), `${newJobDir(id)}/repo`, { stripRoot: false });
      createJob({ id, owner: user.id, token: user.token, brief: { title: clip(form.name, 80) || 'Projet', model }, kind: 'analyze' });
      return c.json({ id }, 201);
    } catch (e) {
      rmSync(jobDir(id), { recursive: true, force: true });
      return c.json({ error: e instanceof RepoError ? e.message : 'Dossier illisible : relancez la sélection.' }, 400);
    }
  },
);

// Présentation ou document (.pptx, .docx, .ppt, .doc, .pdf) : validation immédiate, puis conversion et analyse dans le job (résultat lu via /api/jobs/:id).
app.post(
  '/api/analyze-deck',
  bodyLimit({ maxSize: DECK_LIMITS.bytes + 100_000, onError: (c) => c.json({ error: 'Fichier trop volumineux (30 Mo max).' }, 413) }),
  async (c) => {
    const user = c.get('user');
    if (atAccountLimit(user.id)) return c.json({ error: ACCOUNT_LIMIT_MESSAGE }, 429);
    const file = (await c.req.parseBody()).deck;
    if (!(file instanceof File) || !file.size) return c.json({ error: 'Choisissez un fichier .pptx, .docx, .ppt, .doc ou .pdf.' }, 400);
    const id = randomUUID();
    try {
      const buf = Buffer.from(await file.arrayBuffer());
      const deck = extractDeck(buf, file.name);
      const dir = newJobDir(id);
      mkdirSync(join(dir, 'deck'));
      writeFileSync(join(dir, 'deck', `deck.${deck.ext}`), buf);
      const model = (await listModels(user.id, user.token)).some((m) => m.id === ANALYSIS_MODEL) ? ANALYSIS_MODEL : '';
      const title = clip(file.name.replace(/\.(pptx|ppt|docx|doc|pdf)$/i, ''), 80);
      createJob({ id, owner: user.id, token: user.token, brief: { title, model }, kind: 'analyze', steps: DECK_STEPS, prepare: () => prepareDeck(dir, deck) });
      return c.json({ id }, 201);
    } catch (e) {
      rmSync(jobDir(id), { recursive: true, force: true });
      return c.json({ error: e instanceof DeckError ? e.message : "Impossible de lancer l'analyse." }, 400);
    }
  },
);

// Reformule l'intention de l'utilisateur en brief structuré ; une seule requête en vol par compte.
const improving = new Set();
app.post('/api/improve-focus', bodyLimit({ maxSize: 32_000, onError: (c) => c.json({ error: 'Requête trop volumineuse.' }, 413) }), async (c) => {
  const user = c.get('user');
  const b = await c.req.json().catch(() => ({}));
  const focus = clip(b.focus, 4000);
  const ctx = { title: clip(b.title, 80), description: clip(b.description, 2000), useCase: clip(b.useCase, 4000), audience: clip(b.audience, 1000), features: clip(b.features, 3000), document: clip(b.analysisText, 6000) };
  if (!focus && !Object.values(ctx).some(Boolean)) return c.json({ error: 'Renseignez d’abord le titre et la description.' }, 400);
  if (improving.has(user.id)) return c.json({ error: 'Une amélioration est déjà en cours.' }, 429);
  improving.add(user.id);
  try {
    const model = (await listModels(user.id, user.token)).some((m) => m.id === ANALYSIS_MODEL) ? ANALYSIS_MODEL : '';
    const improved = await improveFocus({
      token: user.token,
      model,
      focus,
      ...ctx,
      tone: clip(b.tone, 500),
      language: b.language === 'en' ? 'en' : 'fr',
      duration: Number.isInteger(b.duration) && b.duration > 0 ? Math.min(b.duration, 600) : undefined,
    });
    return c.json({ focus: improved });
  } catch {
    return c.json({ error: 'Amélioration impossible, réessayez.' }, 502);
  } finally {
    improving.delete(user.id);
  }
});

// Conseil de Sparky : le client n'envoie que des identifiants (étape, champs remplis, éléments montrables) ; une requête en vol par compte.
const advising = new Set();
app.post('/api/sparky-advice', bodyLimit({ maxSize: 4_000, onError: (c) => c.json({ error: 'Requête trop volumineuse.' }, 413) }), async (c) => {
  const user = c.get('user');
  if (advising.has(user.id)) return c.json({ error: 'Un conseil est déjà en cours.' }, 429);
  advising.add(user.id);
  try {
    const model = (await listModels(user.id, user.token)).some((m) => m.id === ANALYSIS_MODEL) ? ANALYSIS_MODEL : '';
    return c.json(await adviseUser({ token: user.token, model, ...cleanContext(await c.req.json().catch(() => ({}))) }));
  } catch (e) {
    const quota = quotaReached(e?.message ?? e);
    return quota ? c.json({ error: quota }, 429) : c.json({ error: 'Conseil indisponible, réessayez.' }, 502);
  } finally {
    advising.delete(user.id);
  }
});

const asArray = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const readFiles = async (list) =>
  Promise.all(asArray(list).filter((f) => f instanceof File && f.size).map(async (f) => ({ buf: Buffer.from(await f.arrayBuffer()) })));

app.post(
  '/api/jobs',
  bodyLimit({ maxSize: (LIMITS.screens * LIMITS.screenBytes) + LIMITS.logoBytes + 1_000_000, onError: (c) => c.json({ error: 'Envoi trop volumineux.' }, 413) }),
  async (c) => {
    const user = c.get('user');

    const form = await c.req.parseBody({ all: true });
    const screens = await readFiles(form.screens);
    asArray(form.captions).forEach((cap, i) => screens[i] && (screens[i].caption = cap));
    const [logo] = await readFiles(form.logo);

    const compare = String(form.compare ?? '') === '1';
    const requested = String(form.videoEngine || DEFAULT_VIDEO_ENGINE);
    const engines = compare ? VIDEO_ENGINES : [requested];
    const available = availableVideoEngines();
    if (!VIDEO_ENGINES.includes(requested)) return c.json({ error: 'Moteur vidéo inconnu.' }, 400);
    if (engines.some((e) => !available[e])) return c.json({ error: 'raea n’est pas installé sur ce serveur.' }, 400);
    if (atAccountLimit(user.id, engines.length)) return c.json({ error: ACCOUNT_LIMIT_MESSAGE }, 429);

    let parsed;
    try {
      parsed = parseBrief(form, screens, logo);
      parsed.brief.model = (await pickModel(user, form.model)) || DEFAULT_TIER;
    } catch (e) {
      return c.json({ error: e.message }, 400);
    }

    // Le brouillon d'où vient la génération donne son identifiant : l'historique suit la même session du formulaire jusqu'à l'archive.
    // La comparaison crée des jobs neufs : elle ne reprend pas l'identifiant du brouillon.
    const sid = String(form.sessionId ?? '');
    const firstId = !compare && SESSION_ID.test(sid) && sid.length >= 8 && !hasJob(sid) && !(await history.exists(sid, user.id)) ? sid : randomUUID();
    const ids = [firstId, ...engines.slice(1).map(() => randomUUID())];
    const saved = [];
    try {
      for (const id of ids) saved.push(writeWorkspace(newJobDir(id), parsed));
    } catch (e) {
      ids.forEach((id) => rmSync(jobDir(id), { recursive: true, force: true }));
      throw e;
    }
    const flow = FLOWS.includes(form.flow) ? form.flow : undefined;
    engines.forEach((videoEngine, i) =>
      createJob({ id: ids[i], owner: user.id, token: user.token, brief: { ...parsed.brief, videoEngine }, flow, input: { shots: saved[i].shots, logo: saved[i].logo, repoContext: parsed.repoContext } }));
    return c.json(compare ? { id: ids[0], ids } : { id: ids[0] }, 201);

  },
);

const own = (c) => getJob(c.req.param('id'), c.get('user').id);

app.get('/api/jobs/:id', (c) => {
  const job = own(c);
  return job ? c.json(publicView(job)) : c.json({ error: 'Introuvable.' }, 404);
});

app.get('/api/jobs/:id/events', (c) => {
  const job = own(c);
  if (!job) return c.json({ error: 'Introuvable.' }, 404);
  return streamSSE(c, async (stream) => {
    const send = (ev) => stream.writeSSE({ event: ev.type, data: JSON.stringify(ev) });
    let finished = false;
    const queue = [];
    let wake;
    const listener = (ev) => (queue.push(ev), wake?.());
    job.listeners.add(listener);
    stream.onAbort(() => (finished = true, wake?.()));
    try {
      await send({ type: 'snapshot', job: publicView(job) });
      if (job.status === 'done' || job.status === 'error') return;
      while (!finished) {
        if (!queue.length) await new Promise((r) => ((wake = r), setTimeout(r, 15_000)));
        if (!queue.length) {
          await stream.writeSSE({ event: 'ping', data: '' }); // maintient la connexion ouverte à travers l'ingress
          continue;
        }
        const ev = queue.shift();
        await send(ev);
        if (ev.type === 'end') break;
      }
    } finally {
      job.listeners.delete(listener);
    }
  });
});

const download = (c, path, headers = {}) => {
  const ext = extname(path).toLowerCase();
  return c.body(readFileSync(path), 200, {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "sandbox; default-src 'none'", // un SVG ou un fichier utilisateur ne doit jamais exécuter de script
    ...headers,
  });
};

app.get('/api/jobs/:id/files/*', (c) => {
  const job = own(c);
  const name = decodeURIComponent(c.req.path.split('/files/')[1] ?? '');
  const path = job?.result?.served[name]; // liste blanche : seuls les fichiers du récap sont servis
  if (!path) return c.json({ error: 'Introuvable.' }, 404);
  const dl = c.req.query('download') === '1' ? { 'Content-Disposition': `attachment; filename="${name.split('/').pop()}"` } : {};
  return download(c, path, dl);
});

app.get('/api/jobs/:id/zip', (c) => {
  const job = own(c);
  if (!job?.result) return c.json({ error: 'Introuvable.' }, 404);
  return download(c, `${jobDir(job.id)}/result.zip`, {
    'Content-Type': 'application/zip',
    'Content-Disposition': `attachment; filename="${job.result.slug}.zip"`,
  });
});

// Entrées d'une génération terminée, pour la rééditer : le formulaire d'origine, sans le jeton ni les secrets.
app.get('/api/jobs/:id/input', (c) => {
  const job = own(c);
  if (!job?.input) return c.json({ error: 'Introuvable.' }, 404);
  return c.json({ brief: job.brief, ...job.input });
});

app.get('/api/jobs/:id/input/:file', (c) => {
  const job = own(c);
  const file = c.req.param('file');
  const { shots = [], logo } = job?.input ?? {};
  const dir = shots.some((s) => s.file === file) ? 'docs/screenshots' : file === logo ? 'assets' : undefined; // liste blanche
  return dir ? download(c, `${jobDir(job.id)}/${dir}/${file}`) : c.json({ error: 'Introuvable.' }, 404);
});

app.get('/api/jobs/:id/slides/:file', (c) => {
  const job = own(c);
  const file = c.req.param('file');
  const path = job && /^\d{2}\.png$/.test(file) ? `${jobDir(job.id)}/slides/${file}` : undefined; // liste blanche
  return path && existsSync(path) ? download(c, path) : c.json({ error: 'Introuvable.' }, 404);
});

app.use('/*', serveStatic({ root: relative(process.cwd(), WEB_DIST).replaceAll('\\', '/') || '.' }));
app.get('*', (c) =>
  existsSync(`${WEB_DIST}/index.html`)
    ? c.html(readFileSync(`${WEB_DIST}/index.html`, 'utf8'))
    : c.text('Front non construit : npm run build.', 404),
);

const port = Number(process.env.PORT ?? 3001);
serve({ fetch: app.fetch, port }, () => console.log(`TeamSparkStudio : http://localhost:${port}`));
