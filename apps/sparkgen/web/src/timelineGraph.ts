import type { Scene, Sortie, Position, SceneChanges, Storyboard } from './api.ts';
import { CHOIX_MAX, CHOIX_MIN } from './api.ts';

export type TimelineNode =
  | { kind: 'scene'; id: string; scene: Scene; position: Position; interactive: boolean; outputs: TimelineOutput[] }
  | { kind: 'sortie'; id: string; sortie: Sortie; position: Position; outputs: TimelineOutput[] };

// `target` null : sortie non reliée. Pour une scène classique sans `suivant` explicite, la cible est la scène suivante.
export type TimelineOutput = { key: string; label: string; target: string | null };

const COL_WIDTH = 260;
const ROW_HEIGHT = 320;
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

// Une fin n'a pas de suite : une sortie, ou une scène classique sans cible, n'affiche ni durée ni « non reliée ».
export const isFinNode = (n: TimelineNode): boolean =>
  n.kind === 'sortie' || (!n.interactive && n.outputs.every((o) => o.target === null));

// Scènes (hors la première, qui est l'entrée) qu'aucun lien n'atteint : elles ne feront jamais partie de l'histoire.
export const scenesSansEntree = (storyboard: Pick<Storyboard, 'scenes' | 'sorties'>): string[] => {
  if (storyboard.scenes.length === 0) return [];
  const linked = new Set(buildTimelineNodes(storyboard).flatMap((n) => n.outputs.flatMap((o) => (o.target ? [o.target] : []))));
  return storyboard.scenes.slice(1).filter((s) => !linked.has(s.id)).map((s) => s.id);
};

// Ce qui empêche la génération vidéo (liste vide = prête). Mêmes règles que le serveur (`planStory`) : tout choix relié, pas de boucle sans choix,
// une fin, et aucune scène rouge (hors fin, sans maquette, ou sans lien entrant).
export const videoIssues = (storyboard: Pick<Storyboard, 'scenes' | 'sorties'>): string[] => {
  if (storyboard.scenes.length === 0) return ['au moins une scène'];
  const nodes = buildTimelineNodes(storyboard);
  const paths = listPaths(storyboard);
  const interactiveIds = new Set(nodes.filter((n) => n.kind === 'scene' && n.interactive).map((n) => n.id));
  const issues: string[] = [];
  if (paths.some((p) => p.end === 'non relié')) issues.push('tous les choix reliés');
  const boucleSansChoix = paths.some((p) => {
    if (p.end !== 'boucle') return false;
    const last = p.steps[p.steps.length - 1].id;
    const start = p.steps.findIndex((s) => s.id === last);
    return !p.steps.slice(start, -1).some((s) => interactiveIds.has(s.id));
  });
  if (boucleSansChoix) issues.push('une fin ou un choix sur chaque boucle');
  if (!nodes.some((n) => isFinNode(n))) issues.push('une scène de fin');
  const titres = new Map(storyboard.scenes.map((s) => [s.id, s.titre]));
  const sansEntree = scenesSansEntree(storyboard).map((id) => `« ${titres.get(id)} »`);
  if (sansEntree.length > 0) issues.push(`un lien entrant pour ${sansEntree.join(', ')}`);
  const sansMaquette = nodes.flatMap((n) => (n.kind === 'scene' && !isFinNode(n) && !n.scene.html ? [n.scene.titre] : []));
  if (sansMaquette.length > 0) issues.push(`une maquette pour ${sansMaquette.map((t) => `« ${t} »`).join(', ')}`);
  return issues;
};

export type PathStep = { id: string; titre: string; choix?: string };
// `fin` : atteint une fin. `non relié` : un choix sans cible. `boucle` : retour sur une scène déjà vue.
export type StoryPath = { steps: PathStep[]; end: 'fin' | 'non relié' | 'boucle'; choixNonRelie?: string };

// Tous les chemins depuis la première scène. `choix` porte le libellé du choix emprunté pour atteindre une étape.
export const listPaths = (storyboard: Pick<Storyboard, 'scenes' | 'sorties'>): StoryPath[] => {
  if (storyboard.scenes.length === 0) return [];
  const nodes = buildTimelineNodes(storyboard);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const paths: StoryPath[] = [];
  const titreOf = (id: string) => {
    const n = byId.get(id);
    return !n ? id : n.kind === 'scene' ? n.scene.titre : n.sortie.titre;
  };
  const visit = (id: string, trail: PathStep[], choix?: string) => {
    if (trail.some((s) => s.id === id)) {
      paths.push({ steps: [...trail, { id, titre: titreOf(id), choix }], end: 'boucle' });
      return;
    }
    const node = byId.get(id);
    if (!node) {
      paths.push({ steps: trail, end: 'non relié' });
      return;
    }
    const next = [...trail, { id, titre: titreOf(id), choix }];
    if (node.kind === 'sortie') {
      paths.push({ steps: next, end: 'fin' });
    } else if (!node.interactive) {
      const target = node.outputs[0]?.target ?? null;
      if (target === null) paths.push({ steps: next, end: 'fin' });
      else visit(target, next);
    } else if (node.outputs.length === 0) {
      paths.push({ steps: next, end: 'fin' });
    } else {
      for (const o of node.outputs) {
        if (o.target === null) paths.push({ steps: next, end: 'non relié', choixNonRelie: o.label });
        else visit(o.target, next, o.label);
      }
    }
  };
  visit(storyboard.scenes[0].id, []);
  return paths;
};

export const canAddOutput = (scene: Scene): boolean =>
  scene.type === 'interactive' && (scene.choix?.length ?? 0) < CHOIX_MAX;

export const canRemoveOutput = (scene: Scene): boolean =>
  scene.type === 'interactive' && (scene.choix?.length ?? 0) > CHOIX_MIN;

// Ajoute une sortie (choix) non reliée à une scène interactive, bornée à CHOIX_MAX.
export const addOutputChanges = (scene: Scene): SceneChanges | null => {
  if (!canAddOutput(scene)) return null;
  const choix = [...(scene.choix ?? []), { libelle: `Choix ${(scene.choix?.length ?? 0) + 1}`, cible: null }];
  return { choix };
};

// Retire la sortie `index` d'une scène interactive, bornée à CHOIX_MIN.
export const removeOutputChanges = (scene: Scene, index: number): SceneChanges | null => {
  if (!canRemoveOutput(scene) || !scene.choix || index < 0 || index >= scene.choix.length) return null;
  return { choix: scene.choix.filter((_, i) => i !== index) };
};

// Change le type d'une scène. Passer en interactive crée deux choix non reliés (à relier à la main).
export const switchTypeChanges = (scene: Scene, interactive: boolean): SceneChanges | null => {
  if (interactive) {
    if (scene.type === 'interactive') return null;
    return {
      type: 'interactive',
      choix: [
        { libelle: 'Choix 1', cible: null },
        { libelle: 'Choix 2', cible: null },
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
    if (!outputKey.startsWith('choix-') || index < 0 || index >= choix.length) return null;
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
