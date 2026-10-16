// Les appels /api passent par la base de Vite : vide à la racine (cas actuel), préfixée si Studio est un jour servi sous un chemin.
// `withBase` est idempotent (une URL déjà préfixée ne commence plus par /api/).
const base = () => (import.meta.env?.BASE_URL ?? '/').replace(/\/$/, '');

export const withBase = (url: string) => (url.startsWith('/api/') ? base() + url : url);

// Connexion unique sur Sparks (/auth est à la racine de l'origine), puis retour à la page courante.
export const loginUrl = () => `/auth/login?next=${encodeURIComponent(location.pathname + location.hash)}`;

// Les ~40 appels fetch / EventSource du front visent /api/… : on les redirige en un seul point plutôt que de les réécrire un par un.
export function installBase() {
  if (!base()) return;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input, init) => nativeFetch(typeof input === 'string' ? withBase(input) : input, init);
  const NativeEventSource = window.EventSource;
  window.EventSource = class extends NativeEventSource {
    constructor(url: string | URL, init?: EventSourceInit) {
      super(typeof url === 'string' ? withBase(url) : url, init);
    }
  };
}
