// Étape d'avancement d'une session StoryBoard : script → generation → design → timeline → video.
// L'étape maximale se déduit de l'état réel du job ; l'étape choisie par l'utilisateur (progression.json) ne peut pas la dépasser.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const ETAPES = ['script', 'generation', 'design', 'timeline', 'video'];
export const ETAPES_PILOTABLES = ['design', 'timeline', 'video'];
const PROGRESSION = 'progression.json';

const rang = (etape) => ETAPES.indexOf(etape);

export function etapeMax({ status, storyboard, frozen }) {
  if (frozen) return 'video';
  if (status === 'queued' || status === 'running') return 'generation';
  if (!storyboard) return 'script';
  return storyboard.themeValidated === false ? 'design' : 'timeline';
}

// L'étape enregistrée est retenue si elle est pilotable et atteignable ; sinon l'étape maximale.
export function resolveEtape({ max, stored }) {
  return ETAPES_PILOTABLES.includes(stored) && rang(stored) <= rang(max) ? stored : max;
}

export function readProgression(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, PROGRESSION), 'utf8')).etape;
  } catch {
    return undefined;
  }
}

export function writeProgression(dir, etape) {
  const file = join(dir, PROGRESSION);
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify({ etape }));
  renameSync(tmp, file);
}
