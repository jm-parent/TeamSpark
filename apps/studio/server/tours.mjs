import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildVisit, groupSteps, httpUrl } from './tour.mjs';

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
  // Les sessions sont perdues au redémarrage ; leurs dossiers deviennent orphelins.
  rmSync(root, { recursive: true, force: true });
  const live = (s) => now() - s.createdAt < (s.tour ? TOUR_TTL.sessionMs : TOUR_TTL.tokenMs);
  const drop = (id) => {
    sessions.delete(id);
    rmSync(join(root, id), { recursive: true, force: true });
  };
  const view = (s) => ({
    id: s.id,
    status: s.tour ? 'received' : 'waiting',
    target: s.target,
    expiresAt: s.createdAt + (s.tour ? TOUR_TTL.sessionMs : TOUR_TTL.tokenMs),
    ...(s.tour && { tour: s.tour, steps: groupSteps(s.tour.events, s.tour.target), markdown: s.markdown }),
  });
  // Jeton absent après usage ; le temps constant porte sur les empreintes, de même longueur.
  const authorized = (id, token) => {
    const s = sessions.get(id);
    const ok = s && s.tokenHash && typeof token === 'string' && live(s) && now() - s.createdAt < TOUR_TTL.tokenMs && timingSafeEqual(s.tokenHash, sha(token));
    return ok ? s : undefined;
  };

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

    canReceive: (id, token) => Boolean(authorized(id, token)),

    receive(id, token, journal, files) {
      const s = authorized(id, token);
      if (!s) throw new TourSessionError('Session de visite invalide ou expirée.', 401);
      const { tour, markdown } = buildVisit(journal, files); // TourError : le jeton reste utilisable
      const dir = join(root, id);
      mkdirSync(dir, { recursive: true });
      // ponytail: écritures synchrones (100 Mo au plus) ; passer à fs/promises si l'envoi bloque la boucle d'événements
      s.tour = { ...tour, shots: tour.shots.map(({ buf, ...meta }) => (writeFileSync(join(dir, `${meta.id}.${meta.ext}`), buf), meta)) };
      s.markdown = markdown;
      delete s.tokenHash;
      return view(s);
    },

    shotFile(id, owner, shotId) {
      const s = sessions.get(id);
      const shot = s && s.owner === owner && live(s) ? s.tour?.shots.find((x) => x.id === shotId) : undefined;
      return shot && { path: join(root, id, `${shot.id}.${shot.ext}`), ext: shot.ext };
    },

    analysisInput(id, owner) {
      const s = sessions.get(id);
      if (!s?.tour || s.owner !== owner || !live(s)) return undefined;
      return { markdown: s.markdown, shots: s.tour.shots.map((x) => ({ id: x.id, ext: x.ext, path: join(root, id, `${x.id}.${x.ext}`) })) };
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