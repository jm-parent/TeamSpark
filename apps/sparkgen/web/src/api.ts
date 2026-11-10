// StoryBoard est servi sous /gen/ derrière le gateway Sparks, qui retire le préfixe avant d'atteindre l'API.
import type { ThemeDesign } from './design.ts';

const BASE = `${import.meta.env?.BASE_URL ?? '/'}api/sparkgen`;

// Miroir de STORYBOARD_LIMITS.scriptMax (server/storyboard.mjs) : le serveur reste la référence.
export const SCRIPT_MAX = 8000;

export type Theme = { nom: string; couleurs: string[]; ambiance: string; design?: ThemeDesign };

export type Position = { x: number; y: number };

// Bornes du nombre de choix d'une scène interactive (miroir de server/storyboard.mjs).
export const CHOIX_MIN = 2;
export const CHOIX_MAX = 4;

// Zone d'un bouton sur la maquette 16:9, en pourcentages du cadre (0-100).
export type Zone = { x: number; y: number; w: number; h: number };
export type Choix = { libelle: string; cible: string | null; zone?: Zone };

export type Scene = {
  id: string;
  titre: string;
  duree: number;
  description: string;
  animation: string;
  // Couleurs imposées à la scène (2 max). Absent : la scène suit le thème.
  palette?: string[];
  // Absent tant que la maquette n'est pas générée (ou si sa génération a échoué).
  html?: string;
  // Storyboard interactif : une scène `interactive` pose une question et envoie vers `choix` (de 2 à 4).
  // `suivant` : absent = scène suivante de la liste, null = fin, sinon id d'une scène ou d'une fin.
  type?: 'scene' | 'interactive';
  // `cible` null : choix pas encore relié (la génération vidéo le refuse). `zone` absente : bouton non localisé.
  choix?: Choix[];

  suivant?: string | null;
  // Place sur le canevas de timeline.
  position?: Position;
};

// Fin de l'histoire. Sans `suivant`, la fin est une carte finale ; avec `suivant`, elle rejoint une scène.
export type Sortie = { id: string; titre: string; suivant?: string | null; position?: Position };


export type Storyboard = { version: 2; script: string; theme: Theme; scenes: Scene[]; sorties?: Sortie[]; themeValidated?: boolean };

export class ApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export type JobEvent =
  | { type: 'log' | 'warning'; text?: string }
  | { type: 'error'; message?: string }
  | { type: 'step'; id?: string }
  | { type: 'done' };

// Étape d'avancement d'une session, calculée côté serveur (voir server/etape.mjs).
export type Etape = 'script' | 'generation' | 'design' | 'timeline' | 'video';

export type Job = {
  id: string;
  status: 'queued' | 'running' | 'done' | 'error' | 'cancelled';
  events: JobEvent[];
  error: string | null;
  storyboard: Storyboard | null;
  // Vrai dès que la vidéo a été lancée : le storyboard n'est plus modifiable.
  frozen?: boolean;
  etape?: Etape;
};

// Le serveur répond toujours { error } en cas d'échec ; le message de repli couvre les réponses non JSON.
async function request<T>(path: string, init: RequestInit, fallback: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, init);
  } catch {
    throw new ApiError('Serveur StoryBoard injoignable.');
  }
  // Pas de session : la connexion GitHub se fait sur Sparks, qui nous ramène ici ensuite.
  if (response.status === 401) {
    window.location.assign(`/auth/login?next=${encodeURIComponent(window.location.pathname)}`);
    throw new ApiError('Connexion GitHub requise.');
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(body.error ?? fallback);
  return body as T;
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Erreur inattendue.';
}

const postScript = (script: string): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ script }),
});

export const improveScript = (script: string) =>
  request<{ script: string }>('/script/improve', postScript(script), 'Amélioration impossible.');

// Exemple préconstruit (storyboard interactif fixe) : un job terminé, sans génération.
export const createExampleStoryboard = () => request<{ id: string }>('/storyboards/example', { method: 'POST' }, 'Chargement de l’exemple impossible.');
export const createBranchingExampleStoryboard = () => request<{ id: string }>('/storyboards/example/embranchements', { method: 'POST' }, 'Chargement de l’exemple impossible.');

// Le sessionId retire le brouillon de la session d'écriture : il est remplacé par le job dans l'historique.
export const createStoryboard = (script: string, sessionId: string) =>
  request<{ id: string }>(
    '/storyboards',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ script, sessionId }),
    },
    'Création du storyboard impossible.',
  );

// Script vide côté serveur : le brouillon est supprimé.
export const saveDraft = (sessionId: string, script: string) =>
  request<{ ok: boolean }>(
    `/drafts/${encodeURIComponent(sessionId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ script }),
    },
    'Brouillon non enregistré.',
  );

// kind : brouillon en cours de rédaction, job en cours (rejoignable), ou archive d'une génération terminée.
export type HistoryItem = {
  kind: 'draft' | 'job' | 'archive';
  id: string;
  title: string;
  script?: string;
  status?: Job['status'];
  etape?: Etape;
  at?: string;
};

export const getHistory = () => request<{ items: HistoryItem[] }>('/history', {}, 'Historique indisponible.');

export const renameHistory = (id: string, title: string) =>
  request<{ ok: boolean }>(
    `/history/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    },
    'Renommage impossible.',
  );

export const deleteHistory = (id: string) =>
  request<{ ok: boolean }>(`/history/${encodeURIComponent(id)}`, { method: 'DELETE' }, 'Suppression impossible.');

// Remet une archive en mémoire (même id) pour l'afficher comme une génération en cours.
export const openHistory = (id: string) =>
  request<{ id: string; status: Job['status']; etape: Etape }>(
    `/history/${encodeURIComponent(id)}/open`,
    { method: 'POST' },
    'Ouverture impossible.',
  );

export const getJob = (id: string) => request<Job>(`/jobs/${id}`, {}, 'Lecture du job impossible.');

export const cancelJob = (id: string) =>
  request<{ status: Job['status'] }>(`/jobs/${id}/cancel`, { method: 'POST' }, 'Annulation impossible.');

export type SceneChanges = {
  description?: string;
  duree?: number;
  palette?: string[];
  type?: 'scene' | 'interactive';
  choix?: Choix[];

  // '' rétablit la scène suivante par défaut ; null termine l'histoire.
  suivant?: string | null;
  position?: Position;
};

const scenePath = (jobId: string, sceneId: string) =>
  `/jobs/${encodeURIComponent(jobId)}/scenes/${encodeURIComponent(sceneId)}`;

export const updateScene = (jobId: string, sceneId: string, changes: SceneChanges) =>
  request<{ scene: Scene }>(
    scenePath(jobId, sceneId),
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changes),
    },
    'Modification de la scène impossible.',
  );

export type ThemeChanges = {
  nom?: string;
  ambiance?: string;
  couleurs?: string[];
  // null supprime le design.
  design?: ThemeDesign | null;
};

export type ThemeImageInput = { mime: 'image/jpeg'; data: string };

export type ThemeProposal = { nom?: string; ambiance?: string; couleurs?: string[]; design?: ThemeDesign };

export const updateTheme = (jobId: string, changes: ThemeChanges) =>
  request<{ theme: Theme }>(
    `/jobs/${encodeURIComponent(jobId)}/theme`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changes),
    },
    'Modification du thème impossible.',
  );

// Ne sauvegarde rien : renvoie une proposition de thème à relire avant enregistrement.
export const importTheme = (jobId: string, images: ThemeImageInput[], hints: string[]) =>
  request<{ proposal: ThemeProposal }>(
    `/jobs/${encodeURIComponent(jobId)}/theme/import`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ images, hints }),
    },
    'Analyse du design impossible.',
  );

// Insère une scène vide à la position `index` (0 à n, n = en fin de liste).
export const insertScene = (jobId: string, index: number) =>
  request<{ scene: Scene }>(
    `/jobs/${encodeURIComponent(jobId)}/scenes`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ index }),
    },
    'Ajout de la scène impossible.',
  );

export const deleteScene = (jobId: string, sceneId: string) =>
  request<{ scenes: Scene[] }>(scenePath(jobId, sceneId), { method: 'DELETE' }, 'Suppression de la scène impossible.');

// `ids` doit contenir les ids actuels, dans le nouvel ordre.
export const reorderScenes = (jobId: string, ids: string[]) =>
  request<{ scenes: Scene[] }>(
    `/jobs/${encodeURIComponent(jobId)}/scenes/order`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    },
    'Réordonnancement impossible.',
  );

export const regenerateScene = (jobId: string, sceneId: string) =>
  request<{ status: Job['status'] }>(
    `${scenePath(jobId, sceneId)}/regenerate`,
    { method: 'POST' },
    'Régénération de la maquette impossible.',
  );

// Relance la détection des boutons sur la maquette. `detected: false` : pas de boutons trouvés, à placer à la main.
export const detectZones = (jobId: string, sceneId: string) =>
  request<{ detected: boolean; scene: Scene }>(
    `${scenePath(jobId, sceneId)}/detect`,
    { method: 'POST' },
    'Détection des boutons impossible.',
  );


export const validateTheme = (jobId: string) =>
  request<{ themeValidated: true }>(
    `/jobs/${encodeURIComponent(jobId)}/theme/validate`,
    { method: 'POST' },
    'Validation du design impossible.',
  );

export const regenerateMockups = (jobId: string) =>
  request<{ status: Job['status'] }>(
    `/jobs/${encodeURIComponent(jobId)}/mockups/regenerate`,
    { method: 'POST' },
    'Régénération des maquettes impossible.',
  );

// Propose une description affinée sans la sauver : l'utilisateur la valide ensuite. Une scène interactive reçoit aussi les libellés des choix proposés.
export const refineScene = (jobId: string, sceneId: string, description: string) =>
  request<{ description: string; duree?: number; choix?: string[] }>(
    `${scenePath(jobId, sceneId)}/refine`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description }),
    },
    'Affinage impossible.',
  );

// Rendu vidéo : `video` est l'état écrit par le serveur (video.json), absent avant le lancement.
export type VideoState = {
  status: 'rendering' | 'done' | 'error';
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
  frame?: number;
  frames?: number;
  error?: string;
};

export type VideoUsage = {
  calls: number;
  aiuCalls: number;
  inputTokens: number;
  outputTokens: number;
  aiu: number;
};

export type VideoStatus = { video: VideoState | null; usage: VideoUsage };

export const startVideo = (jobId: string) =>
  request<{ status: 'rendering' }>(`/jobs/${encodeURIComponent(jobId)}/video`, { method: 'POST' }, 'Lancement de la vidéo impossible.');

export const getVideo = (jobId: string) =>
  request<VideoStatus>(`/jobs/${encodeURIComponent(jobId)}/video`, {}, 'Lecture de la vidéo impossible.');

export const videoFileUrl = (jobId: string) => `${BASE}/jobs/${encodeURIComponent(jobId)}/video/file`;

// Vidéo HyperFrames : état écrit par le serveur (hyperframes.json). Son coût est séparé de celui de la génération.
export type HyperframesState = {
  status: 'rendering' | 'done' | 'error';
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
  error?: string;
};
export type HyperframesEvent = { type: 'log' | 'warning'; text?: string } | { type: 'error'; message?: string } | { type: 'phase'; id: number };
export type HyperframesStatus = { hyperframes: HyperframesState | null; events: HyperframesEvent[]; usage: VideoUsage };
export const startHyperframes = (jobId: string) =>
  request<{ status: 'rendering' }>(`/jobs/${encodeURIComponent(jobId)}/hyperframes`, { method: 'POST' }, 'Lancement de la vidéo HyperFrames impossible.');
export const getHyperframes = (jobId: string) =>
  request<HyperframesStatus>(`/jobs/${encodeURIComponent(jobId)}/hyperframes`, {}, 'Lecture de la vidéo HyperFrames impossible.');
export const hyperframesFileUrl = (jobId: string) => `${BASE}/jobs/${encodeURIComponent(jobId)}/hyperframes/file`;

// Vidéo Brag (skill brag) : même forme que HyperFrames, état écrit par le serveur (brag.json).
export type BragStatus = { brag: HyperframesState | null; events: HyperframesEvent[]; usage: VideoUsage };
export const startBrag = (jobId: string) =>
  request<{ status: 'rendering' }>(`/jobs/${encodeURIComponent(jobId)}/brag`, { method: 'POST' }, 'Lancement de la vidéo Brag impossible.');
export const getBrag = (jobId: string) =>
  request<BragStatus>(`/jobs/${encodeURIComponent(jobId)}/brag`, {}, 'Lecture de la vidéo Brag impossible.');
export const bragFileUrl = (jobId: string) => `${BASE}/jobs/${encodeURIComponent(jobId)}/brag/file`;

// Vidéo Raea (CLI raea) : même forme que Brag, état écrit par le serveur (raea.json).
export type RaeaStatus = { raea: HyperframesState | null; events: HyperframesEvent[]; usage: VideoUsage };
export const startRaea = (jobId: string) =>
  request<{ status: 'rendering' }>(`/jobs/${encodeURIComponent(jobId)}/raea`, { method: 'POST' }, 'Lancement de la vidéo Raea impossible.');
export const getRaea = (jobId: string) =>
  request<RaeaStatus>(`/jobs/${encodeURIComponent(jobId)}/raea`, {}, 'Lecture de la vidéo Raea impossible.');
export const raeaFileUrl = (jobId: string) => `${BASE}/jobs/${encodeURIComponent(jobId)}/raea/file`;

// Storyboard interactif : un MP4 par segment, lecteur HTML et zip, par moteur (état écrit par le serveur : interactive.json pour HyperFrames, interactive-<moteur>.json sinon).
export type InteractiveEngine = 'hyperframes' | 'brag' | 'raea';
export type InteractiveState = {
  status: 'rendering' | 'done' | 'error';
  startedAt: string;
  endedAt?: string;
  durationMs?: number;
  segment?: number;
  segments?: number;
  // Titre de la séquence en cours de rendu (absent entre deux séquences).
  label?: string;
  // Début du rendu de la séquence en cours, sert à estimer l’avancement entre deux étapes.
  segmentStartedAt?: string;
  error?: string;
};
export const startInteractive = (jobId: string, engine: InteractiveEngine) =>
  request<{ status: 'rendering'; segments: number; engine: InteractiveEngine }>(`/jobs/${encodeURIComponent(jobId)}/interactive?engine=${engine}`, { method: 'POST' }, 'Lancement du storyboard interactif impossible.');
export const getInteractive = (jobId: string, engine: InteractiveEngine) =>
  request<{ interactive: InteractiveState | null; segments: number | null; usage: VideoUsage }>(`/jobs/${encodeURIComponent(jobId)}/interactive?engine=${engine}`, {}, 'Lecture du storyboard interactif impossible.');
export const interactiveFileUrl = (jobId: string, engine: InteractiveEngine) => `${BASE}/jobs/${encodeURIComponent(jobId)}/interactive/file?engine=${engine}`;
// Durée moyenne d’une séquence (toutes générations récentes), null tant qu’aucune n’a été mesurée.
export const getSequenceEstimate = () =>
  request<{ ms: number | null }>('/estimates/sequence', {}, 'Lecture de l’estimation impossible.');

// Remplace la liste des fins du storyboard.
export const updateSorties = (jobId: string, sorties: Sortie[]) =>
  request<{ sorties: Sortie[] }>(
    `/jobs/${encodeURIComponent(jobId)}/sorties`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sorties }),
    },
    'Enregistrement des fins impossible.',
  );

// Miroir de server/usage.mjs : totalsOf, byLogin et summaryOf (server/index.mjs).
export type Totals = { generations: number; calls: number; inputTokens: number; outputTokens: number; aiu: number };

export type AdminStats = { totals: Totals; byLogin: (Totals & { login: string })[]; averages: AdminAverages };

// Miroir de metricOf (server/usage.mjs). aiu/ms sont null sans échantillon ; ms seulement pour les unités chronométrées.
export type SeriesPoint = { endedAt: string; aiu: number; ms: number | null };

export type Average = {
  aiu: number | null;
  ms: number | null;
  msMedian: number | null;
  msP90: number | null;
  samples: number;
  timed: number;
  min: number | null;
  max: number | null;
  series: SeriesPoint[];
};

export type SceneAverage = { scene: number; aiu: number; samples: number };

// Durée seule (sans coût) : aucun échantillon donne null.
export type TimeAverage = { ms: number | null; msMedian: number | null; msP90: number | null; samples: number };

export type PlannedScenes = { scenes: number; count: number };

export type DayCount = { day: string; n: number; done: number };

export type AdminAverages = {
  improve: Average;
  creation: Average;
  storyboard: Average;
  maquette: Average;
  sequence: TimeAverage;
  scenes: SceneAverage[];
  storyboardRuns: { total: number; done: number };
  plannedScenes: PlannedScenes[];
  daily: DayCount[];
  breakdown: { plan: number | null; scenes: number | null };
};

export const getAdminStats = () =>
  request<AdminStats>('/admin/stats', {}, 'Statistiques indisponibles.');

// Lien direct : le navigateur télécharge le CSV avec la session courante.
export const adminCsvUrl = `${BASE}/admin/stats?format=csv`;

