import type { TourAnalysis, TourEvent, TourStepView } from './tourFlow';

export const MAX_SHOTS = 8;

export type Edits = { labels: string[]; removedSteps: number[]; maskedEvents: number[] };
export type Maskable = { event: number; label: string; value: string };
export type ReviewMeta = { title: string; context: string; interpretation: string };
export type Rect = { x: number; y: number; w: number; h: number };
export type ShotEdit = { id: string; checked: boolean; caption: string; blurs: Rect[] };

export const defaultEdits = (steps: TourStepView[], analysis?: TourAnalysis): Edits => ({
  labels: steps.map((s, i) => analysis?.stepLabels[i] || s.title),
  removedSteps: [],
  maskedEvents: [],
});

const toggle = (list: number[], n: number) => (list.includes(n) ? list.filter((x) => x !== n) : [...list, n].sort((a, b) => a - b));

export const toggleRemoved = (e: Edits, step: number): Edits => ({ ...e, removedSteps: toggle(e.removedSteps, step) });
export const toggleMasked = (e: Edits, event: number): Edits => ({ ...e, maskedEvents: toggle(e.maskedEvents, event) });
export const setLabel = (e: Edits, step: number, label: string): Edits => ({ ...e, labels: e.labels.map((l, i) => (i === step ? label : l)) });

// Seules les saisies conservées (ni déjà masquées, ni vides) peuvent être masquées à la revue.
export function maskableInputs(step: TourStepView, events: TourEvent[]): Maskable[] {
  return step.actionEvents.flatMap((i) => {
    const e = events[i];
    return e?.type === 'input' && !e.masked && e.value ? [{ event: i, label: e.field?.label ?? '', value: e.value }] : [];
  });
}

export const reviewRequest = (e: Edits, meta: ReviewMeta) => ({ ...meta, labels: e.labels, removedSteps: e.removedSteps, maskedEvents: e.maskedEvents });

// Captures dans l'ordre du parcours : les propositions connues de l'analyse, ou à défaut les 8 premières.
export function initialShots(ids: string[], analysis?: TourAnalysis): ShotEdit[] {
  const proposed = new Map((analysis?.shots ?? []).filter((s) => ids.includes(s.id)).slice(0, MAX_SHOTS).map((s) => [s.id, s.caption]));
  const byDefault = proposed.size === 0;
  return ids.map((id, i) => ({ id, checked: byDefault ? i < MAX_SHOTS : proposed.has(id), caption: proposed.get(id) ?? '', blurs: [] }));
}

export function toggleShot(shots: ShotEdit[], id: string): ShotEdit[] {
  const count = shots.filter((s) => s.checked).length;
  return shots.map((s) => (s.id === id ? { ...s, checked: s.checked ? false : count < MAX_SHOTS } : s));
}

const patch = (shots: ShotEdit[], id: string, change: (s: ShotEdit) => ShotEdit) => shots.map((s) => (s.id === id ? change(s) : s));

export const setCaption = (shots: ShotEdit[], id: string, caption: string) => patch(shots, id, (s) => ({ ...s, caption }));
export const addBlur = (shots: ShotEdit[], id: string, rect: Rect) => patch(shots, id, (s) => ({ ...s, blurs: [...s.blurs, rect] }));
export const removeBlur = (shots: ShotEdit[], id: string, index: number) => patch(shots, id, (s) => ({ ...s, blurs: s.blurs.filter((_, i) => i !== index) }));
export const selected = (shots: ShotEdit[]) => shots.filter((s) => s.checked);

const MIN_BLUR = 0.02;

// Deux points en pixels dans la boîte affichée de l'image → zone normalisée (fractions de l'image).
export function dragToRect(from: { x: number; y: number }, to: { x: number; y: number }, box: { width: number; height: number }): Rect | undefined {
  if (!box.width || !box.height) return undefined;
  const unit = (v: number) => Math.min(1, Math.max(0, v));
  const x1 = unit(Math.min(from.x, to.x) / box.width);
  const x2 = unit(Math.max(from.x, to.x) / box.width);
  const y1 = unit(Math.min(from.y, to.y) / box.height);
  const y2 = unit(Math.max(from.y, to.y) / box.height);
  const rect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  return rect.w >= MIN_BLUR && rect.h >= MIN_BLUR ? rect : undefined;
}