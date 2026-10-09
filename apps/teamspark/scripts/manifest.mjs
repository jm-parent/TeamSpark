import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';

const YOUTUBE_ID = /^[\w-]{11}$/;
const DEFAULT_DURATION = 15;
export const STATUS_MAX = 40;

function parseProject(dir, slug) {
  const errors = [];
  const file = join(dir, slug, 'project.md');
  if (!existsSync(file)) throw new Error(`${slug}: project.md manquant`);
  let d;
  try {
    d = matter(readFileSync(file, 'utf8')).data;
  } catch (e) {
    throw new Error(`${slug}: YAML invalide (${e.reason ?? e.message})`);
  }

  const media = (name) => {
    if (name == null) return undefined;
    if (typeof name !== 'string' || basename(name) !== name || !existsSync(join(dir, slug, name))) {
      errors.push(`fichier introuvable dans le dossier du projet : ${name}`);
      return undefined;
    }
    return `/projects/${slug}/${encodeURIComponent(name)}`;
  };

  if (!d.title || typeof d.title !== 'string') errors.push('title requis');
  const duration = d.duration ?? DEFAULT_DURATION;
  if (typeof duration !== 'number' || duration < 5 || duration > 120) errors.push('duration doit être un nombre entre 5 et 120');
  if (d.video != null && !/\.(mp4|webm)$/i.test(String(d.video))) errors.push('video doit être un fichier .mp4 ou .webm');
  if (d.youtube != null && !YOUTUBE_ID.test(String(d.youtube))) errors.push('youtube doit être un ID de 11 caractères, pas une URL');
  if (d.link != null && !/^(https?:\/\/|mailto:)/.test(String(d.link))) errors.push('link doit commencer par http(s):// ou mailto:');
  if (d.status != null && (typeof d.status !== 'string' || !d.status.trim() || d.status.length > STATUS_MAX))
    errors.push(`status doit être un texte de ${STATUS_MAX} caractères max`);

  const project = {
    slug,
    title: d.title,
    description: d.description ?? '',
    team: (d.team ?? []).map(String),
    logo: media(d.logo),
    images: (d.images ?? []).map(media).filter(Boolean),
    video: media(d.video),
    youtube: d.youtube ? String(d.youtube) : undefined,
    link: d.link ? String(d.link) : undefined,
    status: typeof d.status === 'string' ? d.status.trim() || undefined : undefined,
    duration,
  };
  if (errors.length) throw new Error(`${slug}: ${errors.join(' ; ')}`);
  return project;
}

// Ordre de lecture = ordre alphabétique des dossiers (préfixer 01-, 02-… pour forcer).
export function loadProjects(dir) {
  if (!existsSync(dir)) return [];
  const slugs = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('_'))
    .map((e) => e.name)
    .sort();
  const failures = [];
  const projects = [];
  for (const slug of slugs) {
    try {
      projects.push(parseProject(dir, slug));
    } catch (e) {
      failures.push(e.message);
    }
  }
  if (failures.length) throw new Error(`Projets invalides :\n - ${failures.join('\n - ')}`);
  return projects;
}

function hashDir(dir, slugs) {
  const h = createHash('sha1');
  // Le SHA du commit force un nouveau hash quand seul le code change.
  h.update(process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA ?? '');
  for (const slug of slugs) {
    for (const f of readdirSync(join(dir, slug)).sort()) {
      h.update(`${slug}/${f}`).update(readFileSync(join(dir, slug, f)));
    }
  }
  return h.digest('hex').slice(0, 12);
}

export function writeManifest(projectsDir, publicDir) {
  const projects = loadProjects(projectsDir);
  const out = join(publicDir, 'projects');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const p of projects) {
    cpSync(join(projectsDir, p.slug), join(out, p.slug), {
      recursive: true,
      filter: (src) => basename(src) !== 'project.md',
    });
  }
  const version = hashDir(projectsDir, projects.map((p) => p.slug));
  writeFileSync(join(publicDir, 'manifest.json'), JSON.stringify({ version, projects }, null, 2));
  return { version, projects };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { projects, version } = writeManifest('projects', 'public');
    console.log(`manifest: ${projects.length} projet(s), version ${version}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
