import type { Scene, Sortie, Position, SceneChanges, Storyboard } from './api.ts';
import { CHOIX_MAX, CHOIX_MIN } from './api.ts';

export type TimelineNode =
  | { kind: 'scene'; id: string; scene: Scene; position: Position; interactive: boolean; outputs: TimelineOutput[] }
  | { kind: 'sortie'; id: string; sortie: Sortie; position: Position; outputs: TimelineOutput[] };

// `target` null : sortie non reliée. Pour une scène classique sans `suivant` explicite, la cible est la scène suivante.
export type TimelineOutput = { key: string; label: string; target: string | null };

const COL_WIDTH = 260;
const ROW_HEIGHT = 200;
const ORIGIN = { x: 40, y: 40 };
const COLUMNS = 4;

export const defaultPosition = (index: number): Position => ({
  x: ORIGIN.x + (index % COLUMNS) * COL_WIDTH,
  y: ORIGIN.y + Math.floor(index / COLUMNS) * ROW_HEIGHT,
});

const positionOf = (item: { position?: Position }, index: number): Position =>
  item.position ?? defaultPosition(index);

// Cible par défaut d'une nouvelle sortie : la première scène qui n'est pas `selfId`.
export const defaultTargetId = (scenes: Scene[], selfId?: string): string | null =>
  scenes.find((s) => s.id !== selfId)?.id ?? scenes[0]?.id ?? null;

export const buildTimelineNodes = (storyboard: Pick<Storyboard, 'scenes' | 'sorties'>): TimelineNode[] => {
  const { scenes, sorties = [] } = storyboard;
  const sceneNodes: TimelineNode[] = scenes.map((scene, index) => {
    const interactive = scene.type === 'interactive';
    const outputs: TimelineOutput[] = interactive
      ? (scene.choix ?? []).map((c, i) => ({ key: `choix-${i}`, label: c.libelle, target: c.cible }))
      : [{
          key: 'suivant',
          label: 'Suivant',
          target: scene.suivant === undefined ? (scenes[index + 1]?.id ?? null) : scene.suivant,
        }];
    return { kind: 'scene', id: scene.id, scene, position: positionOf(scene, index), interactive, outputs };
  });
  const sortieNodes: TimelineNode[] = sorties.map((sortie, index) => ({
    kind: 'sortie',
    id: sortie.id,
    sortie,
    position: positionOf(sortie, scenes.length + index),
    outputs: [{ key: 'suivant', label: 'Suivant', target: sortie.suivant ?? null }],
  }));
  return [...sceneNodes, ...sortieNodes];
};

export const canAddOutput = (scene: Scene): boolean =>
  scene.type === 'interactive' && (scene.choix?.length ?? 0) < CHOIX_MAX;

export const canRemoveOutput = (scene: Scene): boolean =>
  scene.type === 'interactive' && (scene.choix?.length ?? 0) > CHOIX_MIN;

// Ajoute une sortie (choix) à une scène interactive, bornée à CHOIX_MAX.
export const addOutputChanges = (scene: Scene, targetId: string | null): SceneChanges | null => {
  if (!canAddOutput(scene) || !targetId) return null;
  const choix = [...(scene.choix ?? []), { libelle: `Choix ${(scene.choix?.length ?? 0) + 1}`, cible: targetId }];
  return { choix };
};

// Retire la sortie `index` d'une scène interactive, bornée à CHOIX_MIN.
export const removeOutputChanges = (scene: Scene, index: number): SceneChanges | null => {
  if (!canRemoveOutput(scene) || !scene.choix || index < 0 || index >= scene.choix.length) return null;
  return { choix: scene.choix.filter((_, i) => i !== index) };
};

// Change le type d'une scène. Passer en interactive crée deux choix vers `targetId`.
export const switchTypeChanges = (
  scene: Scene,
  interactive: boolean,
  targetId: string | null,
): SceneChanges | null => {
  if (interactive) {
    if (scene.type === 'interactive' || !targetId) return null;
    return {
      type: 'interactive',
      choix: [
        { libelle: 'Choix 1', cible: targetId },
        { libelle: 'Choix 2', cible: targetId },
      ],
    };
  }
  return scene.type === 'interactive' ? { type: 'scene' } : null;
};

// Relie une sortie d'un nœud à une cible. `null` retire le lien.
export const linkSceneChanges = (scene: Scene, outputKey: string, targetId: string | null): SceneChanges | null => {
  if (scene.type === 'interactive') {
    const index = Number(outputKey.replace('choix-', ''));
    const choix = scene.choix ?? [];
    if (!outputKey.startsWith('choix-') || index < 0 || index >= choix.length || !targetId) return null;
    return { choix: choix.map((c, i) => (i === index ? { ...c, cible: targetId } : c)) };
  }
  if (outputKey !== 'suivant') return null;
  // Une cible explicite ; null (lien retiré) termine l'histoire.
  return { suivant: targetId };
};

// Relie une fin à une scène (ou la laisse sans lien avec null).
export const linkSortie = (sorties: Sortie[], sortieId: string, targetId: string | null): Sortie[] | null => {
  if (!sorties.some((s) => s.id === sortieId)) return null;
  return sorties.map((s) => (s.id === sortieId ? { ...s, suivant: targetId } : s));
};
