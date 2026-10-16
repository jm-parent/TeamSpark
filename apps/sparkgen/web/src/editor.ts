// Logique pure de l'éditeur : aucune dépendance React, testable avec node --test.

// Bornes miroir de STORYBOARD_LIMITS (server/storyboard.mjs) : le serveur reste la référence, ces règles évitent un aller-retour inutile.
export const LIMITS = { sceneMin: 5, sceneMax: 60, totalMax: 360 };

export type Visual = { type: 'image' | 'texte' | 'aucun'; source?: string };

export type Scene = {
  id: string;
  titre: string;
  duree: number;
  message: string;
  texte_ecran: string;
  visuel: Visual;
};

export type Options = { ton: string; langue: string; logo: string; imageUsage: number };

export type Storyboard = {
  version: 1;
  status: 'draft' | 'validated';
  options: Options;
  scenes: Scene[];
};

const VISUAL_TYPES = ['image', 'texte', 'aucun'];
const nonEmpty = (v: unknown) => typeof v === 'string' && v.trim() !== '';

export function totalDuration(scenes: Scene[]): number {
  return scenes.reduce((sum, scene) => sum + (Number.isFinite(scene.duree) ? scene.duree : 0), 0);
}

// Même ordre et mêmes libellés que validateScene côté serveur, pour que l'utilisateur voie la règle violée.
export function sceneErrors(scene: Scene, index: number): string[] {
  const label = `Scène ${index + 1}`;
  const errors: string[] = [];
  if (!nonEmpty(scene.titre)) errors.push(`${label} : titre obligatoire.`);
  if (!nonEmpty(scene.message)) errors.push(`${label} : message obligatoire.`);
  if (typeof scene.texte_ecran !== 'string') errors.push(`${label} : texte_ecran doit être une chaîne.`);
  if (!Number.isInteger(scene.duree) || scene.duree < LIMITS.sceneMin || scene.duree > LIMITS.sceneMax)
    errors.push(`${label} : la durée doit être un entier entre ${LIMITS.sceneMin} et ${LIMITS.sceneMax} secondes.`);
  if (!VISUAL_TYPES.includes(scene.visuel?.type)) errors.push(`${label} : visuel.type doit être image, texte ou aucun.`);
  else if (scene.visuel.source !== undefined && typeof scene.visuel.source !== 'string')
    errors.push(`${label} : visuel.source doit être une chaîne.`);
  return errors;
}

export function storyboardErrors(scenes: Scene[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  scenes.forEach((scene, i) => {
    if (!nonEmpty(scene.id)) errors.push(`Scène ${i + 1} : id obligatoire.`);
    else if (ids.has(scene.id)) errors.push(`Scène ${i + 1} : id « ${scene.id} » déjà utilisé.`);
    else ids.add(scene.id);
    errors.push(...sceneErrors(scene, i));
  });
  const total = totalDuration(scenes);
  if (total > LIMITS.totalMax) errors.push(`Durée totale de ${total} s : maximum ${LIMITS.totalMax} s.`);
  return errors;
}

export function newSceneId(scenes: Scene[]): string {
  let n = scenes.length + 1;
  while (scenes.some((s) => s.id === `scene-${n}`)) n++;
  return `scene-${n}`;
}

export function createScene(scenes: Scene[]): Scene {
  return {
    id: newSceneId(scenes),
    titre: 'Nouvelle scène',
    duree: LIMITS.sceneMin,
    message: '',
    texte_ecran: '',
    visuel: { type: 'aucun' },
  };
}

export function moveScene(scenes: Scene[], from: number, to: number): Scene[] {
  const next = [...scenes];
  const [scene] = next.splice(from, 1);
  next.splice(to, 0, scene);
  return next;
}
