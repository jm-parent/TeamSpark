import { LIMITS, sniff } from './brief.mjs';
import { asKey } from './history.mjs';

// Brouillons : la session « à moitié remplie », reprise sur n'importe quel navigateur.
// Rangés sous drafts/ (et non sessions/) pour que la règle de cycle de vie Azure puisse leur appliquer un délai propre.
export const DRAFT_IDLE_MS = 7 * 24 * 3600_000; // depuis la dernière modification
export const DRAFT_MAX_MS = 30 * 24 * 3600_000; // plafond depuis la création : au-delà, la règle de cycle de vie supprimerait les captures
export const MAX_DRAFTS = 20;
const MAX_FILES = LIMITS.screens + 1;
const FILE = /^(s|logo)-[a-z0-9]{16}$/; // longueur fixe : aucun nom n'est le préfixe d'un autre (suppression par préfixe côté blob)
const TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml' };

export class DraftError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const clip = (v, max) => String(v ?? '').slice(0, max);

export function createDrafts(store, { now = Date.now, idleMs = DRAFT_IDLE_MS, maxMs = DRAFT_MAX_MS } = {}) {
  const base = (owner, id) => `drafts/${asKey(owner)}/${asKey(id)}/`;
  const alive = (d) => now() - d.updatedAt < idleMs && now() - d.createdAt < maxMs;
  const expiresAt = (d) => Math.min(d.updatedAt + idleMs, d.createdAt + maxMs);
  const read = async (owner, id) => {
    const buf = await store.get(`${base(owner, id)}draft.json`);
    if (!buf) return undefined;
    try {
      const d = JSON.parse(buf.toString('utf8'));
      return alive(d) ? d : undefined;
    } catch {
      return undefined;
    }
  };
  const fileKey = (owner, id, name) => {
    if (!FILE.test(name)) throw new DraftError('Nom de fichier invalide.', 400);
    return `${base(owner, id)}files/${name}`;
  };

  return {
    async save(owner, id, { state, title, flow, step }) {
      if (!state || typeof state !== 'object' || Array.isArray(state)) throw new DraftError('Brouillon invalide.', 400);
      const existing = await store.get(`${base(owner, id)}draft.json`);
      let createdAt = now();
      if (existing) {
        const old = JSON.parse(existing.toString('utf8'));
        if (now() - old.createdAt >= maxMs) throw new DraftError('Ce brouillon est trop ancien : démarrez une nouvelle initiative.', 410);
        createdAt = old.createdAt;
      } else if ((await this.list(owner)).length >= MAX_DRAFTS) {
        throw new DraftError('Trop de brouillons : supprimez-en dans l’historique.', 429);
      }
      const draft = { v: 1, id, owner, title: clip(title, 200), flow: clip(flow, 20), step: clip(step, 40), createdAt, updatedAt: now(), state };
      await store.put(`${base(owner, id)}draft.json`, Buffer.from(JSON.stringify(draft)));
      return { expiresAt: expiresAt(draft) };
    },

    async get(owner, id) {
      const d = await read(owner, id);
      if (!d) return undefined;
      const prefix = `${base(owner, id)}files/`;
      const files = (await store.list(prefix)).map((e) => e.key.slice(prefix.length));
      return { id: d.id, state: d.state, files, updatedAt: d.updatedAt, expiresAt: expiresAt(d) };
    },

    // Fichiers contrôlés comme à l'envoi final (type réel, taille) : un brouillon ne stocke que des images.
    async putFile(owner, id, name, buf, { logo = name.startsWith('logo-') } = {}) {
      const key = fileKey(owner, id, name);
      const limit = logo ? LIMITS.logoBytes : LIMITS.screenBytes;
      const ext = buf.length <= limit && sniff(buf, logo ? ['png', 'jpg', 'webp', 'svg'] : ['png', 'jpg', 'webp']);
      if (!ext) throw new DraftError(logo ? 'Logo : PNG, JPG, WebP ou SVG de 2 Mo max.' : 'Capture : PNG, JPG ou WebP de 5 Mo max.', 400);
      const prefix = `${base(owner, id)}files/`;
      const names = (await store.list(prefix)).map((e) => e.key);
      if (!names.includes(key) && names.length >= MAX_FILES) throw new DraftError('Trop de fichiers dans ce brouillon.', 400);
      await store.put(key, buf);
    },

    async getFile(owner, id, name) {
      if (!(await read(owner, id))) return undefined;
      const buf = await store.get(fileKey(owner, id, name));
      return buf && { buf, type: TYPES[sniff(buf, ['png', 'jpg', 'webp', 'svg'])] ?? 'application/octet-stream' };
    },

    async removeFile(owner, id, name) {
      await store.del(fileKey(owner, id, name));
    },

    async list(owner) {
      const prefix = `drafts/${asKey(owner)}/`;
      const ids = (await store.list(prefix)).map((e) => e.key.slice(prefix.length).match(/^([\w-]+)\/draft\.json$/)?.[1]).filter(Boolean);
      // ponytail: une lecture par brouillon (état complet) ; au-delà de MAX_DRAFTS par compte, séparer un petit index.
      const drafts = await Promise.all(ids.map((id) => read(owner, id)));
      return drafts.filter(Boolean).map((d) => ({
        id: d.id,
        kind: 'video',
        status: 'draft',
        flow: d.flow,
        step: d.step,
        title: d.title,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
        expiresAt: expiresAt(d),
      }));
    },

    async remove(owner, id) {
      await store.del(base(owner, id));
    },

    // Le champ du formulaire est mis à jour aussi : l'auto-sauvegarde suivante ne réécrit pas l'ancien nom. updatedAt conservé.
    async rename(owner, id, title) {
      const d = await read(owner, id);
      if (!d) return false;
      const state = { ...d.state, draft: { ...d.state?.draft, fields: { ...d.state?.draft?.fields, title } } };
      await store.put(`${base(owner, id)}draft.json`, Buffer.from(JSON.stringify({ ...d, title, state })));
      return true;
    },

    async purge() {
      const sessions = new Map();
      for (const { key, at } of await store.list('drafts/')) {
        const session = key.split('/').slice(0, 3).join('/');
        const s = sessions.get(session) ?? { oldest: Infinity, saved: undefined };
        s.oldest = Math.min(s.oldest, at);
        if (key.endsWith('/draft.json')) s.saved = at;
        sessions.set(session, s);
      }
      for (const [session, { oldest, saved }] of sessions) if (now() - (saved ?? oldest) >= idleMs) await store.del(`${session}/`);
    },
  };
}
