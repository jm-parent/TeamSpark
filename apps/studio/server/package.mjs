import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { zipSync } from 'fflate';
import matter from 'gray-matter';
import { loadProjects } from '../../teamspark/scripts/manifest.mjs';

const MAX_VIDEO_BYTES = 20 * 1024 * 1024;
const EXTRAS = ['brag.jpg', 'share-copy.txt', 'brag-plan.md', 'composition-brief.md'];
const MAX_IMAGES = 4;

const probe = (file, args) => {
  try {
    return execFileSync('ffprobe', ['-v', 'error', ...args, file], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return undefined; // ffprobe absent : on saute le contrôle plutôt que de bloquer la livraison
  }
};

// Vidéo muette : retire toute piste audio sans réencoder l'image. ponytail: sans ffprobe/ffmpeg sur le serveur, rien n'est retiré.
const muteVideo = (file) => {
  if (!probe(file, ['-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0'])) return;
  const out = `${file}.muted.mp4`;
  try {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-map', '0:v', '-c', 'copy', '-an', out], { timeout: 120_000, stdio: 'ignore' });
    renameSync(out, file);
  } catch {
    rmSync(out, { force: true });
  }
};

const kindOf = (name) =>
  name === 'project.md' ? 'md' : /^logo\./.test(name) ? 'logo' : /\.(mp4|webm)$/i.test(name) ? 'video' : 'image';

const slugify = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'projet';

const braggedDirs = (jobDir) =>
  readdirSync(jobDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith('brag-output'))
    .map((e) => join(jobDir, e.name));

// brag.mp4 le plus récent produit par /brag, utile quand l'agent ne l'a pas copié dans _spotlight.
const latestVideo = (jobDir) =>
  braggedDirs(jobDir)
    .map((d) => join(d, 'brag.mp4'))
    .filter((p) => existsSync(p) && statSync(p).size > 0)
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];

const assetLogo = (jobDir) => {
  const dir = join(jobDir, 'assets');
  return existsSync(dir) ? readdirSync(dir).find((n) => /^logo\.(svg|png|jpg|webp)$/.test(n)) : undefined;
};

const screenshots = (jobDir) => {
  const dir = join(jobDir, 'docs', 'screenshots');
  return existsSync(dir) ? readdirSync(dir).filter((n) => /\.(png|jpg|webp)$/.test(n)).sort().slice(0, MAX_IMAGES) : [];
};

const hasOutput = (jobDir, brief, root) =>
  (existsSync(root) && readdirSync(root).length > 0) ||
  braggedDirs(jobDir).some((d) => readdirSync(d).some((n) => n === 'brag.mp4' || EXTRAS.includes(n))) ||
  (brief?.logoMode === 'ai' && !!assetLogo(jobDir));

const copyIn = (from, dir, name = basename(from)) => (copyFileSync(from, join(dir, name)), name);

// Rend project.md valide : régénère depuis le formulaire s'il est absent ou illisible, retire les fichiers cités mais absents, rattache vidéo/logo/images trouvés.
function repairProject(dir, jobDir, brief, warnings) {
  const file = join(dir, 'project.md');
  let data;
  try {
    data = matter(readFileSync(file, 'utf8')).data;
    if (!data || typeof data.title !== 'string' || !data.title) throw new Error('title');
  } catch {
    data = { title: brief.title, description: String(brief.description ?? '').slice(0, 160), team: brief.team, link: brief.link || undefined, duration: brief.duration };
    warnings.push("project.md n'était pas exploitable : il a été reconstruit depuis le formulaire.");
  }
  const exists = (n) => typeof n === 'string' && basename(n) === n && existsSync(join(dir, n));
  for (const key of ['logo', 'video']) {
    if (data[key] != null && !exists(data[key])) {
      warnings.push(`« ${key}: ${data[key]} » citait un fichier absent : référence retirée.`);
      delete data[key];
    }
  }
  if (Array.isArray(data.images)) data.images = data.images.filter(exists);
  if (!data.logo) {
    const logo = assetLogo(jobDir);
    if (logo) data.logo = copyIn(join(jobDir, 'assets', logo), dir);
  }
  if (!data.video) {
    const video = latestVideo(jobDir);
    if (video) {
      data.video = copyIn(video, dir, 'brag.mp4');
      const dur = Number(probe(video, ['-show_entries', 'format=duration', '-of', 'csv=p=0']));
      if (dur) data.duration = Math.min(120, Math.max(5, Math.ceil(dur)));
      warnings.push('La vidéo a été rattachée depuis brag-output/.');
    }
  }
  if (!data.video && !data.images?.length) {
    const shots = screenshots(jobDir).map((n) => copyIn(join(jobDir, 'docs', 'screenshots', n), dir));
    if (shots.length) data.images = shots;
  }
  for (const key of Object.keys(data)) if (data[key] === undefined) delete data[key];
  writeFileSync(file, matter.stringify('', data));
}

// Contrôle le dossier produit par spark-gen (comme le fera TeamSpark) et prépare le récap + le zip.
// Avec `brief`, répare et complète ce qui manque ; avec `partial`, accepte un job interrompu s'il reste quelque chose à montrer.
export function buildResult(jobDir, requestedDuration, status = '', { brief, partial = false } = {}) {
  const root = join(jobDir, '_spotlight');
  const warnings = [];
  const slugs = existsSync(root) ? readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()) : [];
  let slug;
  if (slugs.length === 1) slug = slugs[0].name;
  else if (slugs.length > 1 && brief) {
    slug = (slugs.find((e) => existsSync(join(root, e.name, 'project.md'))) ?? slugs[0]).name;
    for (const e of slugs) if (e.name !== slug) renameSync(join(root, e.name), join(root, `_${e.name}`)); // ignoré par loadProjects
    warnings.push(`Plusieurs dossiers _spotlight/ ont été produits : seul « ${slug} » est livré.`);
  } else if (!brief || (partial && !hasOutput(jobDir, brief, root))) throw new Error("spark-gen n'a pas produit de dossier _spotlight/<slug>/.");
  else {
    slug = slugify(brief.title);
    warnings.push("Le dossier _spotlight/ n'a pas été produit : la fiche a été reconstruite depuis le formulaire.");
  }
  const dir = join(root, slug);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'project.md');
  if (brief) repairProject(dir, jobDir, brief, warnings);

  const load = () => {
    // Le statut vient du formulaire, pas du modèle : on l'écrit nous-mêmes dans le front matter.
    if (status) writeFileSync(file, readFileSync(file, 'utf8').replace(/^---\r?\n/, (open) => `${open}status: ${JSON.stringify(status)}\n`));
    return loadProjects(root)[0]; // lève si project.md est invalide ou cite un fichier absent
  };
  let project;
  try {
    project = load();
  } catch (e) {
    if (!brief) throw e;
    rmSync(file); // dernier recours : fiche reconstruite depuis le formulaire
    repairProject(dir, jobDir, brief, warnings);
    project = load();
  }

  const files = readdirSync(dir)
    .sort()
    .map((name) => ({ name, size: statSync(join(dir, name)).size, kind: kindOf(name) }));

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
    muteVideo(videoFile);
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

  // brag-output*/ : bonus hors format TeamSpark (affiche, texte de partage, plans).
  const extras = [];
  for (const d of braggedDirs(jobDir)) {
    for (const name of EXTRAS) {
      const p = join(d, name);
      if (existsSync(p) && !extras.some((x) => x.name === name)) extras.push({ name, path: p, size: statSync(p).size });
    }
  }
  if (partial) warnings.unshift('Génération interrompue : seuls les éléments ci-dessous ont pu être produits.');

  const zip = {};
  for (const f of files) zip[`${slug}/${f.name}`] = new Uint8Array(readFileSync(join(dir, f.name)));
  for (const x of extras) zip[`extras/${x.name}`] = new Uint8Array(readFileSync(x.path));
  writeFileSync(join(jobDir, 'result.zip'), zipSync(zip, { level: 0 })); // mp4/png/jpg sont déjà compressés

  const shareCopy = extras.find((x) => x.name === 'share-copy.txt');
  return {
    slug,
    partial,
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
