import { randomBytes } from 'node:crypto';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { cookieOpts, endSession, startSession } from '@sparks/auth';

const STATE_COOKIE = 'sparks_state';
const NEXT_COOKIE = 'sparks_next';
// Posé à la déconnexion : la prochaine connexion force le choix du compte GitHub.
const SWITCH_COOKIE = 'sparks_switch';
const SWITCH_MS = 30 * 24 * 3600_000;

const required = (name) => {
  const v = process.env[name];
  if (!v) throw new Error(`Variable d'environnement manquante : ${name}`);
  return v;
};

// Redirection après connexion : chemin local uniquement, jamais une URL externe.
export const safeNext = (v) => (typeof v === 'string' && /^\/(?![/\\])/.test(v) ? v : '/');

// Seule connexion GitHub de Sparks : Studio et Gen ne lisent que le cookie posé ici.
export function mountOAuth(app, { fetchImpl = fetch } = {}) {
  const redirectUri = () => `${required('PUBLIC_URL').replace(/\/$/, '')}/auth/callback`;

  app.get('/auth/login', (c) => {
    const state = randomBytes(16).toString('hex');
    setCookie(c, STATE_COOKIE, state, { ...cookieOpts(), maxAge: 600 });
    setCookie(c, NEXT_COOKIE, safeNext(c.req.query('next')), { ...cookieOpts(), maxAge: 600 });
    const url = new URL('https://github.com/login/oauth/authorize');
    url.search = new URLSearchParams({
      client_id: required('GITHUB_CLIENT_ID'),
      redirect_uri: redirectUri(),
      scope: 'read:user',
      state,
      ...(getCookie(c, SWITCH_COOKIE) && { prompt: 'select_account' }),
    }).toString();
    return c.redirect(url.toString());
  });

  app.get('/auth/callback', async (c) => {
    const { code, state } = c.req.query();
    const expected = getCookie(c, STATE_COOKIE);
    const next = safeNext(getCookie(c, NEXT_COOKIE));
    deleteCookie(c, STATE_COOKIE, { path: '/' });
    deleteCookie(c, NEXT_COOKIE, { path: '/' });
    if (!code || !state || state !== expected) return c.text('Connexion GitHub invalide, réessayez.', 400);

    const tokenRes = await fetchImpl('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        client_id: required('GITHUB_CLIENT_ID'),
        client_secret: required('GITHUB_CLIENT_SECRET'),
        code,
        redirect_uri: redirectUri(),
      }),
    });
    const { access_token: token, error, error_description: detail } = await tokenRes.json();
    if (!token) {
      console.error(`OAuth GitHub refusé : ${error} ${detail ?? ''}`);
      return c.text(`GitHub n'a pas délivré de jeton (${error ?? 'réponse vide'} : ${detail ?? 'sans détail'}).`, 502);
    }

    const userRes = await fetchImpl('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'sparks' },
    });
    if (!userRes.ok) return c.text('Impossible de lire le profil GitHub.', 502);
    const user = await userRes.json();

    deleteCookie(c, SWITCH_COOKIE, { path: '/' });
    startSession(c, { token, id: user.id, login: user.login, name: user.name });
    return c.redirect(next);
  });

  app.post('/auth/logout', (c) => {
    endSession(c);
    setCookie(c, SWITCH_COOKIE, '1', { ...cookieOpts(), maxAge: SWITCH_MS / 1000 });
    return c.json({ ok: true });
  });
}
