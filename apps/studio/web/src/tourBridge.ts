// Protocole page ↔ extension : postMessage sur la même fenêtre, relayé par le script de contenu de l'extension (injecté sur l'origine de Studio seulement).
export type ExtMessage =
  | { type: 'pong'; version: string }
  | { type: 'started' }
  | { type: 'state'; recording: boolean; events: number; shots: number }
  | { type: 'uploaded' }
  | { type: 'error'; message: string };

const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 1_000_000 ? (v as number) : 0);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

// Ce qui arrive par postMessage est non fiable : on ne garde que des valeurs bornées.
export function parseExtMessage(data: unknown): ExtMessage | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const d = data as Record<string, unknown>;
  if (d.source !== 'teamspark-ext') return undefined;
  switch (d.type) {
    case 'pong':
      return { type: 'pong', version: text(d.version, 20) };
    case 'started':
      return { type: 'started' };
    case 'state':
      return { type: 'state', recording: d.recording === true, events: count(d.events), shots: count(d.shots) };
    case 'uploaded':
      return { type: 'uploaded' };
    case 'error':
      return { type: 'error', message: text(d.message, 300) || "L'extension a signalé une erreur." };
    default:
      return undefined;
  }
}

export const isHttpUrl = (v: string) => {
  try {
    const p = new URL(v).protocol;
    return p === 'http:' || p === 'https:';
  } catch {
    return false;
  }
};

const send = (msg: Record<string, unknown>) => window.postMessage({ source: 'teamspark-studio', ...msg }, location.origin);

export const bridge = {
  ping: () => send({ type: 'ping' }),
  start: (t: { id: string; token: string; url: string }) => send({ type: 'start', ...t }),
  cancel: () => send({ type: 'cancel' }),
};

// Même fenêtre et même origine seulement : une autre page ou une iframe ne peut pas se faire passer pour l'extension.
export function listen(onMessage: (m: ExtMessage) => void) {
  const handler = (e: MessageEvent) => {
    if (e.source !== window || e.origin !== location.origin) return;
    const m = parseExtMessage(e.data);
    if (m) onMessage(m);
  };
  addEventListener('message', handler);
  return () => removeEventListener('message', handler);
}

export function detectExtension(timeoutMs = 1500): Promise<string | undefined> {
  return new Promise((resolve) => {
    const stop = listen((m) => {
      if (m.type !== 'pong') return;
      clearTimeout(timer);
      stop();
      resolve(m.version || 'inconnue');
    });
    const timer = setTimeout(() => (stop(), resolve(undefined)), timeoutMs);
    bridge.ping();
  });
}