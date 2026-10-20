import type { Draft } from './draft';
import { analyzeTour, fetchTourMarkdown, fetchTourShot, type TourView } from './tourApi';
import { formValues, hostOf, markdownRequest, pickShots, storyboard, type TourAnalysis } from './tourFlow';

export type TourPipelineInput = {
  id: string;
  target: string;
  view: TourView;
  signal: AbortSignal;
  update: (patch: Partial<Draft>) => void;
  fill: (values: Record<string, string>) => void;
  onShots: (items: { file: File; caption: string }[]) => void;
  onStatus: (status: string) => void;
};

// Pipeline commun à ShowFlow et TestFlow, une fois la visite reçue : analyse, captures, markdown, formulaire.
export async function analyseTour({ id, target, view, signal, update, fill, onShots, onStatus }: TourPipelineInput): Promise<TourAnalysis> {
  const title = hostOf(target).slice(0, 80);
  onStatus('Sparky est en train d’analyser…');
  // Le job serveur continue après un abandon : une visite relancée peut recevoir un 429 jusqu'à sa fin.
  const { analysis } = await analyzeTour(id, title, signal);
  signal.throwIfAborted();
  onStatus('Chargement des captures…');
  const picked = pickShots(analysis, (view.tour?.shots ?? []).map((s) => s.id));
  const files = await Promise.all(picked.map(async (p) => ({ file: await fetchTourShot(id, p.id, signal), caption: p.caption })));
  signal.throwIfAborted();
  const markdown = await fetchTourMarkdown(id, markdownRequest(analysis, title));
  signal.throwIfAborted();
  fill(formValues(analysis, title));
  const board = storyboard(analysis.sequences);
  update({ repoContext: markdown, tourDone: true, tourReviewed: false, tourStepCount: view.steps?.length ?? 0, ...(board && { focus: board }) });
  onShots(files);
  return analysis;
}
