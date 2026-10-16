import type { Draft } from './draft';
import { withBase } from './base';

// Ce qui est sauvegardé côté serveur pour reprendre une session : le brouillon, l'ordre et les légendes des captures, le logo.
export type DraftState = {
  draft: Draft;
  shots: { name: string; caption: string }[];
  logo?: string;
  tourAnalysis?: unknown;
};
export type SavedDraft = { id: string; state: DraftState; files: string[]; updatedAt: number; expiresAt: number };

const check = async (r: Response) => {
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Enregistrement du brouillon impossible.');
  return r;
};
const url = (id: string, name?: string) => withBase(`/api/drafts/${encodeURIComponent(id)}${name ? `/files/${encodeURIComponent(name)}` : ''}`);

// 16 caractères en minuscules : le serveur impose ce format (aucun nom n'est le préfixe d'un autre).
export const newFileName = (prefix: 's' | 'logo') => `${prefix}-${crypto.randomUUID().replaceAll('-', '').slice(0, 16)}`;

export async function loadDraft(id: string): Promise<SavedDraft | undefined> {
  const r = await fetch(url(id));
  if (r.status === 404) return undefined;
  return (await check(r)).json();
}

export async function saveDraft(id: string, body: { state: DraftState; title: string; flow: string; step: string }) {
  await check(await fetch(url(id), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
}

export async function uploadDraftFile(id: string, name: string, file: Blob) {
  await check(await fetch(url(id, name), { method: 'PUT', body: file }));
}

export async function deleteDraftFile(id: string, name: string) {
  await check(await fetch(url(id, name), { method: 'DELETE' }));
}

export async function fetchDraftFile(id: string, name: string): Promise<File> {
  const blob = await (await check(await fetch(url(id, name)))).blob();
  return new File([blob], name, { type: blob.type });
}
