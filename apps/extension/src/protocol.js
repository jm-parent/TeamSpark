const MAX_URL = 2000;

export const isHttpUrl = (v) => {
  try {
    const p = new URL(v).protocol;
    return p === 'http:' || p === 'https:';
  } catch {
    return false;
  }
};

// Ce que la page de Studio envoie : toujours non fiable, on ne garde que des champs bornés.
export function parseStudioMessage(data) {
  if (!data || typeof data !== 'object' || data.source !== 'teamspark-studio') return undefined;
  switch (data.type) {
    case 'ping':
      return { type: 'ping' };
    case 'cancel':
      return { type: 'cancel' };
    case 'start': {
      const { id, token, url } = data;
      if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id)) return undefined;
      if (typeof token !== 'string' || !/^[\w-]{43}$/.test(token)) return undefined;
      if (typeof url !== 'string' || url.length > MAX_URL || url.trim() !== url || !isHttpUrl(url)) return undefined;
      return { type: 'start', id, token, url };
    }
    default:
      return undefined;
  }
}

const count = (v) => (Number.isInteger(v) && v >= 0 && v <= 1_000_000 ? v : 0);

// Ce que l'extension envoie à la page de Studio (voir apps/studio/web/src/tourBridge.ts).
export function pageMessage(m) {
  const base = { source: 'teamspark-ext' };
  switch (m?.type) {
    case 'pong':
      return { ...base, type: 'pong', version: String(m.version ?? '').slice(0, 20) };
    case 'started':
    case 'uploaded':
      return { ...base, type: m.type };
    case 'state':
      return { ...base, type: 'state', recording: m.recording === true, events: count(m.events), shots: count(m.shots) };
    case 'error':
      return { ...base, type: 'error', message: String(m.message ?? '').slice(0, 300) };
    default:
      return undefined;
  }
}

export const originPattern = (url) => `${new URL(url).origin}/*`;