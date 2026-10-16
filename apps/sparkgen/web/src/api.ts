import type { Storyboard } from './editor.ts';

export type { Options, Scene, Storyboard, Visual } from './editor.ts';

// Gen est servi sous /gen/ derrière le gateway Sparks, qui retire le préfixe avant d'atteindre l'API.
const BASE = `${import.meta.env?.BASE_URL ?? '/'}api/sparkgen`;

// Erreur métier renvoyée par l'API : `errors` porte les règles violées (PUT storyboard).
export class ApiError extends Error {
  errors: string[];
  constructor(message: string, errors: string[] = []) {
    super(message);
    this.name = 'ApiError';
    this.errors = errors;
  }
}

export type JobEvent =
  | { type: 'log' | 'warning'; text?: string }
  | { type: 'error'; message?: string }
  | { type: 'step'; id?: string }
  | { type: 'done' };

export type Job = {
  id: string;
  kind: 'storyboard' | 'render';
  status: 'queued' | 'running' | 'done' | 'error';
  events: JobEvent[];
  error: string | null;
  storyboard: Storyboard | null;
};

// Le serveur répond toujours { error } en cas d'échec ; le message de repli couvre les réponses non JSON.
async function request<T>(path: string, init: RequestInit, fallback: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, init);
  } catch {
    throw new ApiError('Serveur SparkGen injoignable.');
  }
  // Pas de session : la connexion GitHub se fait sur Sparks, qui nous ramène ici ensuite.
  if (response.status === 401) {
    window.location.assign(`/auth/login?next=${encodeURIComponent(window.location.pathname)}`);
    throw new ApiError('Connexion GitHub requise.');
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(body.error ?? fallback, Array.isArray(body.errors) ? body.errors : []);
  return body as T;
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Erreur inattendue.';
}

// Message principal suivi des règles violées renvoyées par le serveur (PUT storyboard).
export function errorLines(e: unknown): string[] {
  if (e instanceof ApiError) return [e.message, ...e.errors];
  return [errorMessage(e)];
}

const json = (method: string, data: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
});

export function createInputs(files: File[], instruction: string) {
  const form = new FormData();
  for (const file of files) form.append('files', file);
  form.append('instruction', instruction);
  return request<{ id: string }>('/inputs', { method: 'POST', body: form }, 'Envoi des entrées impossible.');
}

export const getJob = (id: string) => request<Job>(`/jobs/${id}`, {}, 'Lecture du job impossible.');

export const saveStoryboard = (id: string, storyboard: Storyboard) =>
  request<{ storyboard: Storyboard }>(`/jobs/${id}/storyboard`, json('PUT', storyboard), 'Enregistrement impossible.');

export const regenerateScene = (jobId: string, sceneId: string, instruction: string) =>
  request<{ storyboard: Storyboard }>(
    `/jobs/${jobId}/scenes/${encodeURIComponent(sceneId)}/regenerate`,
    json('POST', { instruction }),
    'Régénération impossible.',
  );

export const validateStoryboard = (id: string, options: Storyboard['options']) =>
  request<{ storyboard: Storyboard }>(`/jobs/${id}/validate`, json('POST', options), 'Validation impossible.');

export const startRender = (id: string) =>
  request<{ id: string }>(`/jobs/${id}/render`, { method: 'POST' }, 'Lancement du rendu impossible.');

export const videoUrl = (renderId: string) => `${BASE}/jobs/${renderId}/video`;
