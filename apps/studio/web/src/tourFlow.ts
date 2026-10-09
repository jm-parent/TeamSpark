export type TourAnalysis = {
  description: string;
  audience: string;
  useCase: string;
  features: string;
  stepLabels: string[];
  interpretation: string;
  shots: { id: string; caption: string; reason: string }[];
  sequences: { title: string; description: string }[];
};

const MAX_SCREENS = 8;

export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

// Même convention que le parcours PowerPoint : le storyboard proposé devient le « contenu souhaité », modifiable à l'étape Style.
export const storyboard = (sequences: TourAnalysis['sequences']) =>
  sequences.map((s, i) => `${i + 1}. ${[s.title, s.description].filter(Boolean).join(' — ')}`).join('\n');

// Les captures proposées par l'IA, si elles existent encore ; sinon les premières de la visite.
export function pickShots(a: TourAnalysis, available: string[]) {
  const proposed = a.shots.filter((s) => available.includes(s.id)).slice(0, MAX_SCREENS);
  if (proposed.length) return proposed.map(({ id, caption }) => ({ id, caption }));
  return available.slice(0, MAX_SCREENS).map((id) => ({ id, caption: '' }));
}

export const formValues = (a: TourAnalysis, title: string) => ({
  title,
  description: a.description,
  useCase: a.useCase,
  audience: a.audience,
  features: a.features,
});

export const markdownRequest = (a: TourAnalysis, title: string) => ({
  title,
  context: a.description,
  interpretation: a.interpretation,
  labels: a.stepLabels,
});

// Formes renvoyées par GET /api/tours/:id (plans 2 et 3a).
export type TourEvent = { type: string; value?: string; masked?: boolean; field?: { label: string; kind: string } };
export type TourStepView = { title: string; url: string; actions: string[]; actionEvents: number[]; shots: string[]; events: number[] };