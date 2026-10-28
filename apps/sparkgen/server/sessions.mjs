// Historique de StoryBoard : brouillons du script (en cours d'écriture) et archives des générations terminées.
// Rétention : 7 jours après la dernière modification (brouillon) ou la dernière sauvegarde (archive).
import { createBackend } from './usage.mjs';

const DAY_MS = 86_400_000;
export const RETENTION_MS = 7 * DAY_MS;
export const MAX_DRAFTS = 20;
export const TITLE_MAX = 80;
const DEFAULT_TITLE_MAX = 60;
const SAFE_ID = /^[\w-]{1,64}$/;

export class SessionError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const safeId = (v) => {
  const s = String(v);
  if (!SAFE_ID.test(s)) throw new Error('Identifiant invalide.');
  return s;
};
const expired = (at, now) => now - Date.parse(at) > RETENTION_MS;
const firstLine = (script) => String(script ?? '').split('\n').map((l) => l.trim()).find(Boolean) ?? '';

// Titre par défaut : nom du thème si la maquette existe, sinon première ligne du script.
export function defaultTitle(storyboard, script) {
  return (storyboard?.theme?.nom || firstLine(script)).slice(0, DEFAULT_TITLE_MAX) || 'Sans titre';
}

// Un brouillon par session d'écriture : drafts/{compte}/{session}.json. Une archive par job : history/{compte}/{job}/{meta,storyboard}.json.
export function createSessions({ url, dir, now = () => Date.now() }) {
  const backend = createBackend({ url, dir });
  let lastSweep = 0;
  const draftKey = (account, id) => `drafts/${safeId(account)}/${safeId(id)}.json`;
  const archiveKey = (account, id, file) => `history/${safeId(account)}/${safeId(id)}/${file}`;
  const readJson = async (key) => {
    const text = await backend.get(key);
    return text === undefined ? undefined : JSON.parse(text);
  };
  const writeJson = (key, value) => backend.put(key, JSON.stringify(value));
  const delArchive = (metaKey) =>
    Promise.all([backend.del(metaKey), backend.del(metaKey.replace(/meta\.json$/, 'storyboard.json'))]);
  const iso = () => new Date(now()).toISOString();

  const getDraft = async (account, id) => {
    const draft = await readJson(draftKey(account, id));
    return draft && !expired(draft.updatedAt, now()) ? draft : undefined;
  };
  const listDrafts = async (account) => {
    const drafts = await Promise.all((await backend.list(`drafts/${safeId(account)}/`)).map(readJson));
    return drafts.filter((d) => d && !expired(d.updatedAt, now()));
  };

  // Balayage complet au plus une fois par jour : supprime les brouillons et archives expirés de tous les comptes.
  async function sweep() {
    if (now() - lastSweep < DAY_MS) return;
    lastSweep = now();
    for (const key of await backend.list('drafts/')) {
      const draft = await readJson(key);
      if (draft && expired(draft.updatedAt, now())) await backend.del(key);
    }
    for (const key of (await backend.list('history/')).filter((k) => k.endsWith('/meta.json'))) {
      const meta = await readJson(key);
      if (meta && expired(meta.savedAt, now())) await delArchive(key);
    }
  }

  return {
    // Script vide : le brouillon disparaît. Au-delà de MAX_DRAFTS, un nouveau brouillon est refusé.
    async saveDraft(account, id, script) {
      const key = draftKey(account, id);
      if (script.trim() === '') {
        await backend.del(key);
        return undefined;
      }
      const previous = await getDraft(account, id);
      if (!previous) {
        if ((await listDrafts(account)).length >= MAX_DRAFTS) throw new SessionError('Trop de brouillons : supprimez-en dans l’historique.', 429);
      }
      const draft = { sessionId: id, script, title: previous?.title, updatedAt: iso() };
      await writeJson(key, draft);
      await sweep();
      return draft;
    },
    getDraft,
    // Appelé à la création du job : le script passe dans le job, le brouillon n'a plus lieu d'être.
    removeDraft: (account, id) => backend.del(draftKey(account, id)),

    // Archive d'un job terminé. Le titre et la date de création d'une archive existante sont conservés (régénération, renommage).
    async archive(account, { id, status, script, storyboard, createdAt, endedAt, etape }) {
      const metaKey = archiveKey(account, id, 'meta.json');
      const previous = await readJson(metaKey);
      const meta = {
        id,
        status,
        script,
        title: previous?.title ?? defaultTitle(storyboard, script),
        createdAt: previous?.createdAt ?? createdAt,
        endedAt,
        etape,
        savedAt: iso(),
      };
      await writeJson(archiveKey(account, id, 'storyboard.json'), storyboard ?? null);
      await writeJson(metaKey, meta);
      await sweep();
      return meta;
    },
    // Met à jour une archive existante (storyboard et/ou étape) sans toucher à la date de fin ni au titre. Renvoie false si l'archive n'existe pas ou a expiré.
    async updateArchive(account, id, { storyboard, etape }) {
      const metaKey = archiveKey(account, id, 'meta.json');
      const meta = await readJson(metaKey);
      if (!meta || expired(meta.savedAt, now())) return false;
      if (storyboard !== undefined) await writeJson(archiveKey(account, id, 'storyboard.json'), storyboard);
      await writeJson(metaKey, { ...meta, ...(etape !== undefined && { etape }), savedAt: iso() });
      return true;
    },
    readArchive: async (account, id) => {
      const meta = await readJson(archiveKey(account, id, 'meta.json'));
      if (!meta || expired(meta.savedAt, now())) return undefined;
      return { meta, storyboard: await readJson(archiveKey(account, id, 'storyboard.json')) };
    },

    // Brouillons et archives du compte, les plus récents d'abord. Les jobs en cours sont ajoutés par l'appelant.
    async list(account) {
      const drafts = (await listDrafts(account)).map((d) => ({
        kind: 'draft',
        id: d.sessionId,
        title: d.title || defaultTitle(null, d.script),
        script: d.script,
        at: d.updatedAt,
      }));
      const archives = (await Promise.all((await backend.list(`history/${safeId(account)}/`)).filter((k) => k.endsWith('/meta.json')).map(readJson)))
        .filter((m) => m && !expired(m.savedAt, now()))
        .map((m) => ({ kind: 'archive', id: m.id, title: m.title, status: m.status, etape: m.etape, at: m.endedAt }));
      return [...drafts, ...archives].sort((a, b) => b.at.localeCompare(a.at));
    },

    // Renomme une archive, sinon un brouillon. Renvoie false si l'entrée n'existe pas.
    async rename(account, id, title) {
      const metaKey = archiveKey(account, id, 'meta.json');
      const meta = await readJson(metaKey);
      if (meta && !expired(meta.savedAt, now())) {
        await writeJson(metaKey, { ...meta, title });
        return true;
      }
      const draft = await getDraft(account, id);
      if (!draft) return false;
      await writeJson(draftKey(account, id), { ...draft, title });
      return true;
    },
    remove: (account, id) => Promise.all([backend.del(draftKey(account, id)), delArchive(archiveKey(account, id, 'meta.json'))]),
  };
}
