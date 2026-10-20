export const LIMITS = { files: 20, fileBytes: 200_000, totalBytes: 1_000_000, bodyBytes: 2_500_000 };

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const FILE_NAME = /^[\w-][\w.-]{0,79}\.ts$/;
const TOKEN = /^[\w-]{43}$/;
const TOUR_ID = /^[\w-]{1,64}$/;

export function httpUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(400, 'URL invalide.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new HttpError(400, 'URL invalide (http ou https attendu).');
  return url.href;
}

export function validateRun(body) {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Requête invalide.');
  const { tests } = body;
  if (!Array.isArray(tests) || tests.length === 0) throw new HttpError(400, 'Aucun fichier de test.');
  if (tests.length > LIMITS.files) throw new HttpError(400, `${LIMITS.files} fichiers de test maximum.`);

  const names = new Set();
  let total = 0;
  const clean = tests.map((t, i) => {
    if (typeof t?.name !== 'string' || !FILE_NAME.test(t.name)) throw new HttpError(400, `Fichier ${i + 1} : nom .ts invalide.`);
    if (names.has(t.name)) throw new HttpError(400, `${t.name} : nom en double.`);
    names.add(t.name);
    if (typeof t.content !== 'string' || !t.content.trim()) throw new HttpError(400, `${t.name} : fichier vide.`);
    const bytes = Buffer.byteLength(t.content);
    if (bytes > LIMITS.fileBytes) throw new HttpError(400, `${t.name} : 200 Ko maximum.`);
    total += bytes;
    return { name: t.name, content: t.content };
  });
  if (total > LIMITS.totalBytes) throw new HttpError(400, 'Tests trop volumineux (1 Mo maximum).');

  if (!TOUR_ID.test(String(body.tourId ?? ''))) throw new HttpError(400, 'Identifiant de parcours invalide.');
  if (!TOKEN.test(String(body.token ?? ''))) throw new HttpError(400, 'Jeton de parcours invalide.');

  return { tests: clean, baseUrl: httpUrl(body.baseUrl), tourId: body.tourId, token: body.token };
}

export function parseOrigins(raw) {
  return new Set(
    String(raw ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => new URL(s).origin),
  );
}
