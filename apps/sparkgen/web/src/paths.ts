import type { Etape } from './api.ts';

export type EcranJob = 'design' | 'timeline' | 'video';

// Un job terminé sans étape pilotable (génération en cours) s'ouvre sur l'écran Design, qui attend le storyboard.
export const ecranDuJob = (etape?: Etape): EcranJob => (etape === 'timeline' || etape === 'video' ? etape : 'design');

export const cheminJob = (jobId: string, ecran: EcranJob) => `/jobs/${encodeURIComponent(jobId)}/${ecran}`;

export const newSessionId = (): string => crypto.randomUUID();
