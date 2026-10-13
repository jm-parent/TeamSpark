import { useEffect, useState } from 'react';

export type Kind = 'tech' | 'general' | 'deck' | 'tour' | 'folder';
export type LogoMode = 'ai' | 'upload' | 'none';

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
  duration: 20,
  language: 'fr',
  imageUsage: 50,
  toneChoice: '',
  customTone: '',
  focus: '',
  model: '',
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

export const clearDraft = (login: string) => localStorage.removeItem(keyOf(login));

function load(login: string): Draft {
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(login)) ?? 'null');
    if (saved && typeof saved === 'object') return { ...EMPTY, ...saved, fields: { ...EMPTY.fields, ...saved.fields } };
  } catch {
    /* brouillon illisible : on repart de zéro */
  }
  return EMPTY;
}

// Brouillon stocké par compte ; le PAT et les fichiers n'y figurent jamais.
export function useDraft(login: string) {
  const [draft, setDraft] = useState(() => load(login));

  useEffect(() => {
    if (draft === EMPTY) return;
    try {
      localStorage.setItem(keyOf(login), JSON.stringify(draft));
    } catch {
      /* quota plein ou stockage désactivé : la persistance est un confort */
    }
  }, [draft, login]);

  const update = (patch: Partial<Draft> | ((d: Draft) => Partial<Draft>)) =>
    setDraft((d) => ({ ...d, ...(typeof patch === 'function' ? patch(d) : patch) }));
  const clear = () => (clearDraft(login), setDraft(EMPTY));
  return { draft, update, clear };
}
