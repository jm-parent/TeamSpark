import { randomUUID } from 'node:crypto';
import { asKey } from './history.mjs';

// Signalements des utilisateurs : un JSON par message dans `feedback/`, sans expiration (l'administrateur les supprime une fois traités).
export const FEEDBACK_TYPES = ['bug', 'idee', 'autre'];
export const MAX_TEXT = 2000;
const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 5;

export class FeedbackError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const clip = (v, max) => String(v ?? '').trim().slice(0, max);

// Contexte joint automatiquement : jamais de contenu de formulaire, seulement où se trouvait l'utilisateur.
export function cleanFeedback({ type, text, context } = {}) {
  const body = clip(text, MAX_TEXT);
  if (!body) throw new FeedbackError('Décrivez le problème en quelques mots.', 400);
  const c = context && typeof context === 'object' ? context : {};
  return {
    type: FEEDBACK_TYPES.includes(type) ? type : 'autre',
    text: body,
    context: {
      page: clip(c.page, 200),
      step: clip(c.step, 40),
      version: clip(c.version, 20),
      jobId: /^[\w-]{1,64}$/.test(String(c.jobId ?? '')) ? String(c.jobId) : '',
      lastError: clip(c.lastError, 500),
      userAgent: clip(c.userAgent, 200),
    },
  };
}

export function createFeedback(store, { now = Date.now } = {}) {
  const recent = new Map(); // compte -> dates des derniers envois

  return {
    async add(owner, login, input) {
      const clean = cleanFeedback(input);
      const at = now();
      const sent = (recent.get(owner) ?? []).filter((t) => at - t < WINDOW_MS);
      if (sent.length >= MAX_PER_WINDOW) throw new FeedbackError('Trop de signalements d’affilée : réessayez dans quelques minutes.', 429);
      recent.set(owner, [...sent, at]);
      const id = `${String(at).padStart(14, '0')}-${randomUUID().slice(0, 8)}`;
      await store.put(`feedback/${id}.json`, Buffer.from(JSON.stringify({ id, at, login: clip(login, 80), ...clean })));
      return id;
    },

    // Les plus récents d'abord.
    async list(limit = 200) {
      const keys = (await store.list('feedback/')).map((e) => e.key).filter((k) => k.endsWith('.json')).sort().reverse().slice(0, limit);
      const items = await Promise.all(
        keys.map(async (k) => {
          try {
            return JSON.parse((await store.get(k)).toString('utf8'));
          } catch {
            return undefined;
          }
        }),
      );
      return items.filter(Boolean);
    },

    remove: (id) => store.del(`feedback/${asKey(id)}.json`),
  };
}
