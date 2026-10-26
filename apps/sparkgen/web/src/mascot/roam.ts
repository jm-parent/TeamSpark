// Déplacement horizontal de la mascotte : elle marche, fait demi-tour au bord et s'arrête parfois.
export const ROAM_SPEED = 40; // px par seconde
export const ROAM_MARGIN = 12; // px depuis le bord de l'écran
const PAUSE_CHANCE_PER_S = 0.15;

export type Roam = { x: number; dir: 1 | -1; pause: number };

export const initialRoam = (): Roam => ({ x: 0, dir: 1, pause: 0 });

const pauseMs = (rand: () => number) => 1000 + rand() * 2500;

export function stepRoam(r: Roam, dtMs: number, maxX: number, rand: () => number): Roam {
  if (r.pause > 0) return { ...r, pause: Math.max(0, r.pause - dtMs) };
  const raw = r.x + (r.dir * ROAM_SPEED * dtMs) / 1000;
  if (raw <= 0 || raw >= maxX) {
    return { x: Math.min(Math.max(raw, 0), maxX), dir: r.dir === 1 ? -1 : 1, pause: pauseMs(rand) };
  }
  if (rand() < (PAUSE_CHANCE_PER_S * dtMs) / 1000) {
    return { x: raw, dir: r.dir, pause: pauseMs(rand) };
  }
  return { x: raw, dir: r.dir, pause: 0 };
}
