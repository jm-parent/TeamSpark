export const CAPTURE = { minGapMs: 600, settleMs: 900, thumb: 16, similarBelow: 4 };

// Combien attendre avant de capturer après un événement ; undefined : pas de capture.
export function captureDelay(event) {
  switch (event.type) {
    case 'navigate':
    case 'click':
    case 'submit':
      return CAPTURE.settleMs;
    case 'mark':
      return 0;
    default:
      return undefined;
  }
}

// Miniatures en niveaux de gris : un écart moyen faible = même écran (le flux vidéo n'est jamais identique au pixel près).
export function isDuplicate(a, b, below = CAPTURE.similarBelow) {
  if (!a || !b || a.length !== b.length) return false;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length < below;
}

export class CaptureScheduler {
  constructor({ capture, minGapMs = CAPTURE.minGapMs, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
    this.capture = capture;
    this.minGapMs = minGapMs;
    this.now = now;
    this.setTimer = (fn, ms) => setTimer(fn, ms);
    this.clearTimer = (id) => clearTimer(id);
    this.timer = undefined;
    this.last = -Infinity;
    this.stopped = false;
  }

  // Une nouvelle demande remplace la précédente : plusieurs événements rapprochés donnent une seule capture.
  request(delayMs) {
    if (this.stopped) return;
    this.clearTimer(this.timer);
    this.timer = this.setTimer(() => this.fire(), delayMs);
  }

  fire() {
    this.timer = undefined;
    const wait = this.last + this.minGapMs - this.now();
    if (wait > 0) return this.request(wait);
    this.last = this.now();
    return Promise.resolve(this.capture()).catch(() => {});
  }

  stop() {
    this.stopped = true;
    this.clearTimer(this.timer);
  }
}