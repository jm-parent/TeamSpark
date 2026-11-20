import type { ModelId } from './models';

export type StepState = 'pending' | 'active' | 'done';

export interface Step {
  label: string;
  state: StepState;
  startedAt: number | null;
  endedAt: number | null;
  log: string[];
}

export type JobStatus = 'queued' | 'running' | 'done' | 'error';

export type VideoApproach = 'hybride' | 'reinterpretation' | 'habillage';

// Libellés et explications affichés pour chaque approche de « Maxxer cette vidéo ».
export const VIDEO_APPROACHES: { id: VideoApproach; title: string; description: string }[] = [
  { id: 'hybride', title: 'Hybride (recommandée)', description: 'Vos plans réels sont la matière : titres, transitions et fin sont construits autour.' },
  { id: 'reinterpretation', title: 'Réinterprétation', description: 'Un film motion design refait à partir de l’analyse. La vidéo sert de référence.' },
  { id: 'habillage', title: 'Habillage', description: 'La vidéo reste plein cadre ; on ajoute des titres animés, des transitions et une fin.' },
];

export interface PackageState {
  status: 'running' | 'done' | 'error';
  progress: number;
  step: string;
  error: string | null;
}

export interface Job {
  id: string;
  title: string;
  kind: 'image' | 'video';
  approach: VideoApproach | null;
  status: JobStatus;
  error: string | null;
  style: { slug: string; name: string } | null;
  prompt: string;
  model: ModelId | null;
  steps: Step[];
  hasVideo: boolean;
  hasWebp: boolean;
  package: PackageState | null;
}

export interface HistoryItem {
  id: string;
  title: string;
  kind: 'image' | 'video';
  status: JobStatus;
  style: { slug: string; name: string } | null;
  createdAt: number;
  endedAt: number | null;
  expiresAt: number | null;
  hasVideo: boolean;
}

export interface Style {
  slug: string;
  name: string;
  icone: string;
  category: string;
  resume: string;
}

export interface StyleCatalogue {
  categories: string[];
  styles: Style[];
}

async function readError(response: Response): Promise<string> {
  const data = await response.json().catch(() => null);
  return data?.error ?? `Erreur ${response.status}`;
}

const BASE = `${import.meta.env.BASE_URL}api/wake`;

export async function fetchStyles(): Promise<StyleCatalogue> {
  const response = await fetch(`${BASE}/styles`);
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function createJob(image: File, styleSlug: string | null, prompt: string, model: ModelId): Promise<Job> {
  const body = new FormData();
  body.append('image', image);
  if (styleSlug) body.append('style', styleSlug);
  body.append('model', model);
  if (prompt.trim()) body.append('prompt', prompt.trim());
  const response = await fetch(`${BASE}/jobs`, { method: 'POST', body });
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function fetchJob(id: string): Promise<Job> {
  const response = await fetch(`${BASE}/jobs/${encodeURIComponent(id)}`);
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function improvePrompt(prompt: string, styleSlug: string | null, model: ModelId): Promise<string> {
  const response = await fetch(`${BASE}/prompt/improve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: prompt.trim(), style: styleSlug ?? '', model }),
  });
  if (!response.ok) throw new Error(await readError(response));
  const data: { prompt: string } = await response.json();
  return data.prompt;
}

export interface StepStat {
  label: string;
  averageMs: number | null;
  count: number;
}

export interface ModelStat {
  id: string;
  name: string;
  runs: number;
  done: number;
  failed: number;
  successRate: number | null;
  cost: { low: number; mid: number; high: number };
  costPerRun: number | null;
  inputTokens: number;
  outputTokens: number;
  apiCalls: number;
  averageApiMs: number | null;
  averageDurationMs: number | null;
  steps: StepStat[];
}

export interface AccountQuota {
  key: string;
  label: string;
  unlimited: boolean;
  included: number;
  used: number;
  remainingPercent: number;
  overage: number;
  overageAllowed: boolean;
  resetDate: string | null;
}

export interface AdminStats {
  spread: number;
  totalRuns: number;
  models: ModelStat[];
  account: { quotas?: AccountQuota[]; error?: string };
}

export async function fetchAdminStats(): Promise<AdminStats> {
  const response = await fetch(`${BASE}/admin/stats`);
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export async function fetchHistory(): Promise<HistoryItem[]> {
  const response = await fetch(`${BASE}/history`);
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()).items;
}

export async function renameHistory(id: string, title: string): Promise<void> {
  const response = await fetch(`${BASE}/history/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
  if (!response.ok) throw new Error(await readError(response));
}

export async function deleteHistory(id: string): Promise<void> {
  const response = await fetch(`${BASE}/history/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!response.ok) throw new Error(await readError(response));
}

export async function createVideoJob(video: File, approach: VideoApproach, prompt: string, model: ModelId): Promise<Job> {
  const body = new FormData();
  body.append('video', video);
  body.append('approach', approach);
  body.append('model', model);
  if (prompt.trim()) body.append('prompt', prompt.trim());
  const response = await fetch(`${BASE}/video-jobs`, { method: 'POST', body });
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}

export const webpUrl = (id: string) => `${BASE}/jobs/${encodeURIComponent(id)}/webp`;
export const downloadWebpUrl = (id: string) => `${webpUrl(id)}?download=1`;
export const packageUrl = (id: string) => `${BASE}/jobs/${encodeURIComponent(id)}/package`;
export const downloadPackageUrl = (id: string) => `${packageUrl(id)}?download=1`;
export const sourceUrl = (id: string) => `${BASE}/jobs/${encodeURIComponent(id)}/source`;
// Une vidéo maxxée est servie par la route MP4 de tout job (images : animated.mp4 ; vidéos : la version avec son d'origine).
export const mp4Url = (id: string) => `${BASE}/jobs/${encodeURIComponent(id)}/video`;
export const downloadMp4Url = (id: string) => `${mp4Url(id)}?download=1`;
export const logsUrl = (id: string, format: 'json' | 'md') => `${BASE}/jobs/${encodeURIComponent(id)}/logs?format=${format}`;

export async function startPackage(id: string): Promise<Job> {
  const response = await fetch(`${BASE}/jobs/${encodeURIComponent(id)}/package`, { method: 'POST' });
  if (!response.ok) throw new Error(await readError(response));
  return response.json();
}
