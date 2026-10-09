import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { httpUrl } from './tour.mjs';

export const TOUR_TTL = { tokenMs: 60 * 60_000, sessionMs: 24 * 3600_000, maxPerOwner: 3 };

export class TourSessionError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const sha = (s) => createHash('sha256').update(s).digest();

// Sessions en mémoire, comme les jobs du runner : un redémarrage du serveur les perd.
export function createTourStore({ root, now = Date.now }) {
  const sessions = new Map();
  const live = (s) => now() - s.createdAt < TOUR_TTL.sessionMs;
  const drop = (id) => {
    sessions.delete(id);
    rmSync(join(root, id), { recursive: true, force: true });
  };
  const view = (s) => ({ id: s.id, status: 'waiting', target: s.target, expiresAt: s.createdAt + TOUR_TTL.sessionMs });

  return {
    create(owner, url) {
      const target = httpUrl(url, 'URL du site');
      const open = [...sessions.values()].filter((s) => s.owner === owner && live(s)).length;
      if (open >= TOUR_TTL.maxPerOwner) throw new TourSessionError("Trop de visites en cours : abandonnez-en une avant d'en démarrer une autre.", 429);
      const token = randomBytes(32).toString('base64url');
      const s = { id: randomUUID(), owner, target, createdAt: now(), tokenHash: sha(token) };
      sessions.set(s.id, s);
      return { id: s.id, token, target, tokenExpiresAt: s.createdAt + TOUR_TTL.tokenMs };
    },

    get(id, owner) {
      const s = sessions.get(id);
      return s && s.owner === owner && live(s) ? view(s) : undefined;
    },

    discard(id, owner) {
      const s = sessions.get(id);
      if (!s || s.owner !== owner) return false;
      drop(id);
      return true;
    },

    sweep() {
      for (const [id, s] of sessions) if (!live(s)) drop(id);
    },
  };
}