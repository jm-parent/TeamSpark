import { withBase } from './base';
import { sparkySay } from './sparkyStore';

export type DeckAnalysis = {
  description: string;
  audience: string;
  useCase: string;
  features: string;
  markdown: string;
  slideCount: number;
  slides: { n: number; file: string; caption: string }[];
  sequences: { title: string; description: string }[];
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const slideUrl = (id: string, n: number) => withBase(`/api/jobs/${id}/slides/${String(n).padStart(2, '0')}.png`);

export async function startDeckAnalysis(file: File): Promise<string> {
  const data = new FormData();
  data.set('deck', file);
  const r = await fetch('/api/analyze-deck', { method: 'POST', body: data });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error ?? 'Analyse impossible.');
  return body.id;
}

export async function waitForAnalysis<T = DeckAnalysis>(id: string, signal?: AbortSignal): Promise<{ title: string; analysis: T; durationMs: number }> {
  let said = '';
  for (;;) {
    signal?.throwIfAborted();
    await sleep(3000);
    const r = await fetch(`/api/jobs/${id}`);
    const j = await r.json();
    if (j.status === 'error') throw Object.assign(new Error(j.error ?? 'Analyse impossible.'), { log: (j.log ?? []) as string[] });
    if (!r.ok) throw new Error(j.error ?? 'Analyse impossible.');
    if (j.status === 'done') return { title: j.title, analysis: j.analysis, durationMs: j.durationMs };
    const line = j.say?.at(-1) as string | undefined;
    if (line && line !== said) {
      said = line;
      sparkySay(line, 'hint');
    }
  }
}

export async function startFolderAnalysis(zip: Uint8Array, name: string): Promise<string> {
  const data = new FormData();
  data.set('folder', new Blob([zip as BlobPart], { type: 'application/zip' }), 'folder.zip');
  data.set('name', name);
  const r = await fetch('/api/analyze-folder', { method: 'POST', body: data });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error ?? 'Analyse impossible.');
  return body.id;
}

export async function fetchSlide(id: string, n: number): Promise<File> {
  const r = await fetch(slideUrl(id, n));
  if (!r.ok) throw new Error('Ce document a expiré : relancez l’analyse.');
  return new File([await r.blob()], `${String(n).padStart(2, '0')}.png`, { type: 'image/png' });
}
