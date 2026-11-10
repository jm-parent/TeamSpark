import { useState } from 'react';

export type Kind = 'tech' | 'general' | 'deck' | 'tour' | 'folder' | 'test';
export type LogoMode = 'ai' | 'upload' | 'none';
export type VideoEngine = 'brag' | 'hyperframes' | 'raea';
// « all » lance les trois moteurs sur le même brief.
export type VideoChoice = VideoEngine | 'all';

export type Draft = {
  kind?: Kind;
  reached: string[];
  fields: Record<'title' | 'description' | 'useCase' | 'audience' | 'features' | 'team' | 'link' | 'status', string>;
  logoMode: LogoMode;
  duration: number;
  language: 'fr' | 'en';
  imageUsage: number;
  toneChoice: string;
  customTone: string;
  focus: string;
  model: string;
  videoEngine: VideoChoice;
  repoUrl: string;
  repoContext: string;
  analysisText: string;
  repoDone: boolean;
  wantAnalysis: boolean;
  shotCount: number;
  deckJobId: string;
  deckSlideCount: number;
  deckDone: boolean;
  folderName: string;
  folderFileCount: number;
  folderDone: boolean;
  tourUrl: string;
  tourId: string;
  tourTarget: string;
  tourStepCount: number;
  tourDone: boolean;
  tourReviewed: boolean;
};

export const EMPTY: Draft = {
  reached: [],
  fields: { title: '', description: '', useCase: '', audience: '', features: '', team: '', link: '', status: '' },
  logoMode: 'ai',
  duration: 40,
  language: 'fr',
  imageUsage: 50,
  toneChoice: '',
  customTone: '',
  focus: '',
  model: '',
  videoEngine: 'brag',
  repoUrl: '',

  repoContext: '',
  analysisText: '',
  repoDone: false,
  wantAnalysis: true,
  shotCount: 0,
  deckJobId: '',
  deckSlideCount: 0,
  deckDone: false,
  folderName: '',
  folderFileCount: 0,
  folderDone: false,
  tourUrl: '',
  tourId: '',
  tourTarget: '',
  tourStepCount: 0,
  tourDone: false,
  tourReviewed: false,
};

const keyOf = (login: string) => `teamspark-draft:${login}`;
const pointerKey = (login: string) => `teamspark-session:${login}`;

// Ancien brouillon local (avant les sessions côté serveur) : repris une fois, puis supprimé.
export const clearDraft = (login: string) => localStorage.removeItem(keyOf(login));

const complete = (saved: Partial<Draft>): Draft => ({ ...EMPTY, ...saved, fields: { ...EMPTY.fields, ...saved.fields } });

function loadLegacy(login: string): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(login)) ?? 'null');
    if (saved && typeof saved === 'object') return complete(saved);
  } catch {
    /* brouillon illisible : on repart de zéro */
  }
  return EMPTY;
}

const readPointer = (login: string) => {
  try {
    return localStorage.getItem(pointerKey(login)) ?? undefined;
  } catch {
    return undefined;
  }
};

// Le brouillon vit côté serveur (session) ; le navigateur ne retient que l'identifiant de la session en cours. Le PAT n'y figure jamais.
export function useDraft(login: string) {
  const [sessionId, setId] = useState(() => readPointer(login));
  const [draft, setDraft] = useState(() => (readPointer(login) ? EMPTY : loadLegacy(login)));

  const setSessionId = (id?: string) => {
    try {
      if (id) localStorage.setItem(pointerKey(login), id);
      else localStorage.removeItem(pointerKey(login));
    } catch {
      /* stockage désactivé : la reprise automatique au rechargement est un confort, la session reste dans l'historique */
    }
    setId(id);
  };
  const update = (patch: Partial<Draft> | ((d: Draft) => Partial<Draft>)) =>
    setDraft((d) => ({ ...d, ...(typeof patch === 'function' ? patch(d) : patch) }));
  const hydrate = (saved: Partial<Draft>) => setDraft(complete(saved));
  // Détache la session en cours (elle reste dans l'historique) et repart d'un formulaire vide.
  const clear = () => (clearDraft(login), setSessionId(undefined), setDraft(EMPTY));
  return { draft, update, clear, hydrate, sessionId, setSessionId };
}
