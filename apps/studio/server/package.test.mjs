import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { unzipSync } from 'fflate';
import { buildResult } from './package.mjs';

const fixture = (frontMatter, files = {}) => {
  const job = mkdtempSync(join(tmpdir(), 'studio-pkg-'));
  const dir = join(job, '_spotlight', 'mon-outil');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'project.md'), `---\n${frontMatter}\n---\n`);
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  return job;
};

test('récap, champs omis et zip au format TeamSpark', () => {
  const job = fixture('title: Mon outil\ndescription: "Un outil."\nlogo: logo.svg\nduration: 20', { 'logo.svg': '<svg/>' });
  mkdirSync(join(job, 'brag-output'));
  writeFileSync(join(job, 'brag-output', 'share-copy.txt'), 'Salut');

  const r = buildResult(job, 20);
  assert.equal(r.slug, 'mon-outil');
  assert.deepEqual(r.omitted, ['team', 'images', 'video', 'link']);
  assert.ok(r.warnings.some((w) => /vidéo/.test(w)));
  assert.equal(r.shareCopy, 'Salut');

  const zip = unzipSync(new Uint8Array(readFileSync(join(job, 'result.zip'))));
  assert.deepEqual(Object.keys(zip).sort(), ['extras/share-copy.txt', 'mon-outil/logo.svg', 'mon-outil/project.md']);
});

test('le statut du formulaire est écrit dans project.md', () => {
  const job = fixture('title: Mon outil');
  const r = buildResult(job, 20, 'Recherche "dev"');
  assert.match(r.projectMd, /^---\nstatus: "Recherche \\"dev\\""\ntitle: Mon outil/);
  assert.doesNotMatch(buildResult(fixture('title: X'), 20).projectMd, /status/);
});

test('refuse un project.md qui cite un fichier absent ou un dossier manquant', () => {
  assert.throws(() => buildResult(fixture('title: X\nlogo: absent.svg'), 20), /introuvable/);
  assert.throws(() => buildResult(mkdtempSync(join(tmpdir(), 'studio-empty-')), 20), /_spotlight/);
});

const brief = { title: 'Mon Outil Génial', description: 'Un outil.', team: ['Ada'], link: 'https://x.test', duration: 20, logoMode: 'ai' };

test('avec le formulaire : fiche reconstruite, logo, vidéo et plan récupérés sans _spotlight', () => {
  const job = mkdtempSync(join(tmpdir(), 'studio-salvage-'));
  mkdirSync(join(job, 'assets'));
  writeFileSync(join(job, 'assets', 'logo.svg'), '<svg/>');
  mkdirSync(join(job, 'brag-output'));
  writeFileSync(join(job, 'brag-output', 'brag.mp4'), 'v');
  writeFileSync(join(job, 'brag-output', 'brag-plan.md'), '# plan');

  const r = buildResult(job, 20, '', { brief, partial: true });
  assert.equal(r.slug, 'mon-outil-genial');
  assert.equal(r.partial, true);
  assert.match(r.projectMd, /title: Mon Outil Génial/);
  assert.match(r.projectMd, /video: brag\.mp4/);
  assert.match(r.projectMd, /logo: logo\.svg/);
  assert.deepEqual(r.omitted, ['images']);
  assert.deepEqual(r.extras.map((x) => x.name), ['brag-plan.md']);
  assert.ok(r.warnings.some((w) => /interrompue/.test(w)));
});

test('partiel : rien à récupérer = erreur', () => {
  assert.throws(() => buildResult(mkdtempSync(join(tmpdir(), 'studio-nothing-')), 20, '', { brief: { ...brief, logoMode: 'none' }, partial: true }), /_spotlight/);
});

test('avec le formulaire : référence cassée retirée, YAML invalide reconstruit, plusieurs slugs', () => {
  const broken = buildResult(fixture('title: X\nlogo: absent.svg'), 20, '', { brief });
  assert.doesNotMatch(broken.projectMd, /absent/);
  assert.ok(broken.warnings.some((w) => /absent/.test(w)));

  const yaml = buildResult(fixture('title: X\ndescription: a: b: c'), 20, '', { brief });
  assert.match(yaml.projectMd, /title: Mon Outil Génial/);

  const job = fixture('title: Un');
  mkdirSync(join(job, '_spotlight', 'autre'));
  const multi = buildResult(job, 20, '', { brief });
  assert.equal(multi.slug, 'mon-outil');
  assert.ok(multi.warnings.some((w) => /Plusieurs/.test(w)));
});
