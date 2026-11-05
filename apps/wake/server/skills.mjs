// Dossier de skills donné au SDK : seul le skill wake y figure. Il est créé hors du job : la porte d'écriture,
// limitée au dossier du job, ne le couvre pas.
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export function createSkillsDir(skillDir) {
  const root = mkdtempSync(join(tmpdir(), 'wake-skills-'));
  symlinkSync(resolve(skillDir), join(root, 'wake'), 'junction');
  return root;
}

// Supprime le dossier et son lien, sans suivre le lien vers le skill.
export function removeSkillsDir(root) {
  rmSync(root, { recursive: true, force: true });
}
