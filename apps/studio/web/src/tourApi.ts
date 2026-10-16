import { waitForAnalysis } from './deckApi';
import { withBase } from './base';
import type { TourAnalysis, TourEvent, TourStepView } from './tourFlow';

export type TourSession = { id: string; token: string; target: string; tokenExpiresAt: number };
export type TourView = {
  id: string;
  status: 'waiting' | 'received';
  target: string;
  expiresAt: number;
  tour?: { events: TourEvent[]; shots: { id: string; ext: 'png' | 'jpg' }[] };
  steps?: TourStepView[];
  markdown?: string;
};

const JSON_HEADERS = { 'Content-Type': 'application/json' };

async function json<T>(r: Response, fallback: string): Promise<T> {
  const body = (await r.json().catch(() => null)) ?? {};
  if (!r.ok) throw new Error(body.error ?? fallback);
  return body as T;
}

export const createTour = (url: string) =>
  fetch('/api/tours', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ url }) }).then((r) => json<TourSession>(r, 'Impossible de démarrer la visite.'));

export async function getTour(id: string, signal?: AbortSignal): Promise<TourView> {
  const r = await fetch(`/api/tours/${id}`, { signal });
  if (r.status === 404) throw new Error('La session de visite a expiré : recommencez.');
  return json<TourView>(r, 'Visite indisponible.');
}

// Un échec de nettoyage ne doit jamais gêner l'utilisateur : la session expire de toute façon.
export const discardTour = (id: string) => fetch(`/api/tours/${id}`, { method: 'DELETE' }).then(() => undefined, () => undefined);

const delay = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Annulé', 'AbortError'));
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Annulé', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });

export async function waitForTour(id: string, signal: AbortSignal): Promise<TourView> {
  for (;;) {
    signal.throwIfAborted();
    const view = await getTour(id, signal);
    if (view.status === 'received') return view;
    await delay(2000, signal);
  }
}

export async function analyzeTour(id: string, title: string, onLog: (line: string) => void, signal?: AbortSignal) {
  const r = await fetch(`/api/tours/${id}/analyze`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ title }) });
  const { id: jobId } = await json<{ id: string }>(r, 'Analyse impossible.');
  return waitForAnalysis<TourAnalysis>(jobId, onLog, signal);
}

export const fetchTourMarkdown = (id: string, body: object) =>
  fetch(`/api/tours/${id}/markdown`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body) })
    .then((r) => json<{ markdown: string }>(r, 'Document de visite indisponible.'))
    .then((b) => b.markdown);

export async function fetchTourShot(id: string, shotId: string, signal?: AbortSignal): Promise<File> {
  const r = await fetch(`/api/tours/${id}/shots/${shotId}`, { signal });
  if (!r.ok) throw new Error('Capture indisponible : la visite a peut-être expiré, recommencez.');
  const blob = await r.blob();
  return new File([blob], `${shotId}.${blob.type === 'image/jpeg' ? 'jpg' : 'png'}`, { type: blob.type });
}

export const shotUrl = (id: string, shotId: string) => withBase(`/api/tours/${id}/shots/${shotId}`);
