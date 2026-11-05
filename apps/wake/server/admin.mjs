// Administrateurs Wake : même liste que Studio et SparkGen (STUDIO_ADMINS).
const LOGIN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export const normalizeLogin = (v) => {
  const login = String(v ?? '').trim().toLowerCase();
  return LOGIN.test(login) ? login : null;
};

export const parseLogins = (csv) => String(csv ?? '').split(',').map(normalizeLogin).filter(Boolean);

export const isAdmin = (login, env = process.env) => {
  const normalized = normalizeLogin(login);
  return normalized !== null && parseLogins(env.STUDIO_ADMINS).includes(normalized);
};
