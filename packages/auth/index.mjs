import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';

// Session Sparks : seule l'app `sparks` l'écrit (après l'OAuth GitHub), Studio et Gen ne font que la lire.
export const COOKIE = 'sparks_session';
export const SESSION_MS = 8 * 3600_000;

const key = () => {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("Variable d'environnement manquante : SESSION_SECRET");
  return createHash('sha256').update(secret).digest();
};

// Session sans base : le jeton GitHub vit uniquement dans un cookie chiffré (AES-256-GCM), illisible côté navigateur.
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

export const cookieOpts = () => ({
  httpOnly: true,
  sameSite: 'Lax',
  path: '/',
  secure: (process.env.PUBLIC_URL ?? '').startsWith('https://'),
});

export const startSession = (c, { token, id, login, name }) =>
  setCookie(c, COOKIE, seal({ token, id, login, name: name || undefined, exp: Date.now() + SESSION_MS }), {
    ...cookieOpts(),
    maxAge: SESSION_MS / 1000,
  });

export const endSession = (c) => deleteCookie(c, COOKIE, { path: '/' });

// Garde des routes /api : pose `user` (jeton, id, login, name, account) ou répond 401.
export const requireSession = async (c, next) => {
  const s = session(c);
  if (!s) return c.json({ error: 'Connexion GitHub requise.' }, 401);
  c.set('user', { ...s, account: String(s.id) });
  await next();
};
