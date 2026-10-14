import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';

const COOKIE = 'ts_session';
const STATE_COOKIE = 'ts_state';
const SESSION_MS = 8 * 3600_000;

const required = (name) => {
  const v = process.env[name];
  if (!v) throw new Error(`Variable d'environnement manquante : ${name}`);
  return v;
};

const key = () => createHash('sha256').update(required('SESSION_SECRET')).digest();

// Session sans base : le token vit uniquement dans un cookie chiffré (AES-256-GCM), illisible côté navigateur.
export function seal(data) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(data), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64url');
}

export function unseal(value) {
  try {
    const b = Buffer.from(value, 'base64url');
    const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    const data = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
    return data.exp > Date.now() ? data : undefined;
  } catch {
    return undefined;
  }
}

export const session = (c) => {
  const v = getCookie(c, COOKIE);
  return v ? unseal(v) : undefined;
};

const secure = () => (process.env.PUBLIC_URL ?? '').startsWith('https://');
const cookieOpts = { httpOnly: true, sameSite: 'Lax', path: '/', secure: secure() };

export function mountAuth(app) {
  const redirectUri = () => `${required('PUBLIC_URL').replace(/\/$/, '')}/auth/callback`;

  app.get('/auth/login', (c) => {
    const state = randomBytes(16).toString('hex');
    setCookie(c, STATE_COOKIE, state, { ...cookieOpts, maxAge: 600 });
    const url = new URL('https://github.com/login/oauth/authorize');
    url.search = new URLSearchParams({
      client_id: required('GITHUB_CLIENT_ID'),
      redirect_uri: redirectUri(),
      scope: 'read:user',
      state,
    }).toString();
    return c.redirect(url.toString());
  });

  app.get('/auth/callback', async (c) => {
    const { code, state } = c.req.query();
    const expected = getCookie(c, STATE_COOKIE);
    deleteCookie(c, STATE_COOKIE, { path: '/' });
    if (!code || !state || state !== expected) return c.text('Connexion GitHub invalide, réessayez.', 400);

    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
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

    const userRes = await fetch('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'teamspark-studio' },
    });
    if (!userRes.ok) return c.text("Impossible de lire le profil GitHub.", 502);
    const user = await userRes.json();

    setCookie(c, COOKIE, seal({ token, id: user.id, login: user.login, name: user.name || undefined, exp: Date.now() + SESSION_MS }), {
      ...cookieOpts,
      maxAge: SESSION_MS / 1000,
    });
    return c.redirect('/');
  });

  app.post('/auth/logout', (c) => {
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  // Garde commune à toutes les routes /api.
  app.use('/api/*', async (c, next) => {
    const s = session(c);
    if (!s) return c.json({ error: 'Connexion GitHub requise.' }, 401);
    c.set('user', s);
    await next();
  });
}
