import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const LIMITS = { screens: 40, screenBytes: 5_000_000, logoBytes: 2_000_000, minDuration: 40, maxDuration: 120 };

const MAGIC = {
  png: (b) => b.length > 8 && b.readUInt32BE(0) === 0x89504e47,
  jpg: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: (b) => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP',
  svg: (b) => /<svg[\s>]/i.test(b.toString('utf8', 0, 2048)),
};

export const sniff = (buf, allowed) => allowed.find((ext) => MAGIC[ext](buf));

const text = (v, max) => String(v ?? '').trim().slice(0, max);

// Valide le formulaire (champs texte + fichiers déjà lus en Buffer). Lève une Error au message affichable.
export function parseBrief(fields, screens, logo) {
  const title = text(fields.title, 80);
  const description = text(fields.description, 2000);
  const useCase = text(fields.useCase, 4000);
  if (!title) throw new Error('Le titre est obligatoire.');
  if (!description) throw new Error('La description est obligatoire.');
  if (!useCase) throw new Error("Le cas d'usage est obligatoire.");

  const link = text(fields.link, 500);
  if (link && !/^https?:\/\//.test(link)) throw new Error('Le lien doit commencer par http(s)://');

  const duration = fields.duration === '' || fields.duration == null ? LIMITS.minDuration : Number(fields.duration);
  if (!Number.isInteger(duration) || duration < LIMITS.minDuration || duration > LIMITS.maxDuration)
    throw new Error(`La durée doit être un entier entre ${LIMITS.minDuration} et ${LIMITS.maxDuration} secondes.`);

  const imageUsage = fields.imageUsage === '' || fields.imageUsage == null ? 50 : Number(fields.imageUsage);
  if (!Number.isInteger(imageUsage) || imageUsage < 0 || imageUsage > 100)
    throw new Error('Le réglage des images doit être un entier entre 0 et 100.');

  const language = fields.language === '' || fields.language == null ? 'fr' : fields.language;
  if (!['fr', 'en'].includes(language)) throw new Error('Langue invalide.');

  const logoMode = fields.logoMode ?? 'ai';
  if (!['ai', 'upload', 'none'].includes(logoMode)) throw new Error('Mode de logo invalide.');
  if (logoMode === 'upload' && !logo) throw new Error('Fichier de logo manquant.');

  if (screens.length > LIMITS.screens) throw new Error(`${LIMITS.screens} captures maximum.`);
  const checkedScreens = screens.map((s, i) => {
    const ext = s.buf.length <= LIMITS.screenBytes && sniff(s.buf, ['png', 'jpg', 'webp']);
    if (!ext) throw new Error(`Capture ${i + 1} : PNG, JPG ou WebP de ${LIMITS.screenBytes / 1e6} Mo max.`);
    return { ext, buf: s.buf, caption: text(s.caption, 200) };
  });

  let checkedLogo;
  if (logoMode === 'upload') {
    const ext = logo.buf.length <= LIMITS.logoBytes && sniff(logo.buf, ['png', 'jpg', 'webp', 'svg']);
    if (!ext) throw new Error(`Logo : PNG, JPG, WebP ou SVG de ${LIMITS.logoBytes / 1e6} Mo max.`);
    checkedLogo = { ext, buf: logo.buf };
  }

  const team = String(fields.team ?? '')
    .split(/[,\n]/)
    .map((n) => n.trim())
    .filter(Boolean)
    .slice(0, 5);

  return {
    brief: {
      title,
      description,
      useCase,
      audience: text(fields.audience, 1000),
      features: text(fields.features, 3000),
      team,
      link,
      status: text(fields.status, 40),
      duration,
      imageUsage,
      language,
      logoMode,
      tone: text(fields.tone, 500),
      focus: text(fields.focus, 4000),
    },
    screens: checkedScreens,
    logo: checkedLogo,
    repoContext: text(fields.repoContext, 60_000),
  };
}

// Reconstitue un dépôt minimal que spark-gen et /brag savent lire (README, docs/screenshots, assets).
export function writeWorkspace(dir, { brief, screens, logo, repoContext }) {
  mkdirSync(join(dir, 'docs', 'screenshots'), { recursive: true });
  mkdirSync(join(dir, 'assets'), { recursive: true });

  const shots = screens.map((s, i) => {
    const file = `${String(i + 1).padStart(2, '0')}.${s.ext}`;
    writeFileSync(join(dir, 'docs', 'screenshots', file), s.buf);
    return { file, caption: s.caption };
  });
  if (logo) writeFileSync(join(dir, 'assets', `logo.${logo.ext}`), logo.buf);
  if (repoContext) writeFileSync(join(dir, 'docs', 'repo-context.md'), repoContext + '\n');

  const screensList = shots
    .map((s, i) => `${i + 1}. ![${s.caption || `Écran ${i + 1}`}](docs/screenshots/${s.file})${s.caption ? ` ${s.caption}` : ''}`)
    .join('\n');
  const readme = [
    `# ${brief.title}\n\n> ${brief.description}`,
    brief.audience && `## Pour qui ?\n\n${brief.audience}`,
    `## Cas d'usage\n\n${brief.useCase}`,
    brief.features && `## Fonctionnalités\n\n${brief.features}`,
    shots.length && `## Écrans\n\nDans l'ordre du parcours utilisateur.\n\n${screensList}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  writeFileSync(join(dir, 'README.md'), readme + '\n');

  // Les infos que spark-gen déduirait de git / du code : ici elles viennent du formulaire.
  const { title, team, link, duration, imageUsage, language, logoMode, tone, focus } = brief;
  writeFileSync(join(dir, 'studio-brief.json'), JSON.stringify({ title, team, link, duration, imageUsage, language, logoMode, tone, focus }, null, 2));
  return { screenCount: shots.length, shots, logo: logo && `logo.${logo.ext}` };
}
