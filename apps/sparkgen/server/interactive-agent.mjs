// Rendu d'un segment du storyboard interactif avec un moteur agent (Brag ou Raea), même contrat que renderSegmentHyperframes.
// Le moteur monte le segment dans un dossier de travail ; le MP4 produit est copié à l'emplacement du segment.
// Les zones des libellés viennent du stockage (ou sont mesurées) et sont transmises au prompt pour que le moteur place les boutons.
import { copyFileSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BRAG_MP4, BRAG_OUTPUT, bragPrompt } from './brag.mjs';
import { RAEA_MP4, RAEA_OUTPUT, raeaPrompt } from './raea.mjs';
import { measureZones } from './video.mjs';

export const SEGMENT_AGENTS = {
  brag: { label: 'Brag', skill: 'brag', output: BRAG_OUTPUT, mp4: BRAG_MP4, prompt: bragPrompt },
  raea: { label: 'Raea', skill: null, output: RAEA_OUTPUT, mp4: RAEA_MP4, prompt: raeaPrompt },
};

// `choix` : [{ libelle, zone }] avec zone null si elle n'est pas enregistrée. Une zone manquante après détection
// n'envoie pas la session : renderInteractive signale le choix introuvable.
export async function renderSegmentAgent({ engine, scenes, theme, output, workDir, choix, skillPath, ask, emit = () => {}, launchBrowser, measure = measureZones }) {
  const { label, skill, output: dirName, mp4, prompt } = SEGMENT_AGENTS[engine];
  const measured = choix.some((c) => !c.zone) ? await measure({ scenes, labels: choix.map((c) => c.libelle), launchBrowser }) : null;
  const placed = choix.map((c, i) => ({ libelle: c.libelle, zone: c.zone ?? measured?.[i] ?? null }));
  const zones = placed.map((c) => c.zone);
  if (zones.some((z) => !z)) return { zones };

  mkdirSync(workDir, { recursive: true });
  writeFileSync(join(workDir, 'storyboard.json'), JSON.stringify({ version: 1, theme, scenes }, null, 2));
  emit({ type: 'log', text: `${label} : montage du segment` });
  const reply = await ask(prompt({ jobDir: workDir, scenes, theme, skillPath: skill ? skillPath : null, zones: placed }), `interactive-${engine}`);
  const produced = join(workDir, dirName, mp4);
  if (!existsSync(produced) || statSync(produced).size === 0) {
    const why = String(reply ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    throw new Error(`${label} n’a pas produit de vidéo pour ce segment.${why ? ` Réponse de l’agent : ${why}` : ''}`);
  }
  copyFileSync(produced, output);
  rmSync(workDir, { recursive: true, force: true });
  return { zones };
}
