export function buildForm(journal, files) {
  const form = new FormData();
  form.set('journal', JSON.stringify(journal));
  for (const f of files) form.set(f.name, f.data instanceof Blob ? f.data : new Blob([f.data]), f.name);
  return form;
}

// Le jeton ne sert qu'à cette requête ; un journal refusé ne le consomme pas, on peut donc réessayer.
export async function uploadVisit(studioOrigin, id, token, journal, files, fetchImpl = fetch) {
  const r = await fetchImpl(`${studioOrigin}/ext/tours/${id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: buildForm(journal, files), signal: AbortSignal.timeout(120_000) });
  if (r.ok) return;
  const body = await r.json().catch(() => null);
  throw new Error(typeof body?.error === 'string' ? body.error : `Envoi refusé (${r.status}).`);
}