import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { loadProjects } from '../../teamspark/scripts/manifest.mjs';

const MAX_VIDEO_BYTES = 20 * 1024 * 1024;

const probe = (file, args) => {
  try {
    return execFileSync('ffprobe', ['-v', 'error', ...args, file], { encoding: 'utf8', timeout: 20_000 }).trim();
  } catch {
    return undefined; // ffprobe absent : on saute le contrôle plutôt que de bloquer la livraison
  }
};

const kindOf = (name) =>
  name === 'project.md' ? 'md' : /^logo\./.test(name) ? 'logo' : /\.(mp4|webm)$/i.test(name) ? 'video' : 'image';

// Contrôle le dossier produit par spark-gen (comme le fera TeamSpark) et prépare le récap + le zip.
export function buildResult(jobDir, requestedDuration, status = '') {
  const root = join(jobDir, '_spotlight');
  const slugs = existsSync(root) ? readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()) : [];
  if (slugs.length !== 1) throw new Error("spark-gen n'a pas produit de dossier _spotlight/<slug>/.");
  const slug = slugs[0].name;
  const dir = join(root, slug);

  // Le statut vient du formulaire, pas du modèle : on l'écrit nous-mêmes dans le front matter.
  if (status) {
    const md = join(dir, 'project.md');
    writeFileSync(md, readFileSync(md, 'utf8').replace(/^---\r?\n/, (open) => `${open}status: ${JSON.stringify(status)}\n`));
  }

  const [project] = loadProjects(root); // lève si project.md est invalide ou cite un fichier absent

  const files = readdirSync(dir)
    .sort()
    .map((name) => ({ name, size: statSync(join(dir, name)).size, kind: kindOf(name) }));

  const warnings = [];
  const omitted = [];
  if (!project.team.length) omitted.push('team');
  if (!project.logo) omitted.push('logo');
  if (!project.images.length) omitted.push('images');
  if (!project.video) {
    omitted.push('video');
    warnings.push("La vidéo n'a pas pu être générée : voir le journal.");
  }
  if (!project.link) omitted.push('link');

  let videoSeconds;
  if (project.video) {
    const videoFile = join(dir, decodeURIComponent(project.video.split('/').pop()));
    const size = statSync(videoFile).size;
    if (size > MAX_VIDEO_BYTES) warnings.push(`brag.mp4 dépasse 20 Mo (${(size / 1048576).toFixed(1)} Mo).`);
    const dur = Number(probe(videoFile, ['-show_entries', 'format=duration', '-of', 'csv=p=0']));
    if (dur) {
      videoSeconds = dur;
      const tolerance = Math.max(2, requestedDuration * 0.1);
      if (Math.abs(dur - requestedDuration) > tolerance)
        warnings.push(`Durée réelle ${dur.toFixed(1)} s pour ${requestedDuration} s demandées.`);
    }
  }

  // brag-output*/ : bonus hors format TeamSpark (affiche, texte de partage, plan).
  const extras = [];
  for (const e of readdirSync(jobDir, { withFileTypes: true })) {
    if (!e.isDirectory() || !e.name.startsWith('brag-output')) continue;
    for (const name of ['brag.jpg', 'share-copy.txt', 'brag-plan.md']) {
      const p = join(jobDir, e.name, name);
      if (existsSync(p) && !extras.some((x) => x.name === name)) extras.push({ name, path: p, size: statSync(p).size });
    }
  }

  const zip = {};
  for (const f of files) zip[`${slug}/${f.name}`] = new Uint8Array(readFileSync(join(dir, f.name)));
  for (const x of extras) zip[`extras/${x.name}`] = new Uint8Array(readFileSync(x.path));
  writeFileSync(join(jobDir, 'result.zip'), zipSync(zip, { level: 0 })); // mp4/png/jpg sont déjà compressés

  const shareCopy = extras.find((x) => x.name === 'share-copy.txt');
  return {
    slug,
    projectMd: readFileSync(join(dir, 'project.md'), 'utf8'),
    files,
    extras: extras.map(({ name, size }) => ({ name, size })),
    shareCopy: shareCopy && readFileSync(shareCopy.path, 'utf8'),
    omitted,
    warnings,
    videoSeconds,
    // Chemins servables (relatifs au dossier du job), liste blanche construite ici.
    served: Object.fromEntries([
      ...files.map((f) => [f.name, join(dir, f.name)]),
      ...extras.map((x) => [`extras/${x.name}`, x.path]),
    ]),
  };
}
