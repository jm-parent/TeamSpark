import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { zipSync } from 'fflate';
import { describeRepo, extractCode, fetchRepo, isSkippedPath, parseRepoUrl } from './repo.mjs';

test('filtres : dossiers de build (casse ignorée), secrets, binaires', () => {
  for (const p of ['Bin/Debug/a.cs', 'src/obj/x.cs', 'App/bin/Release/net8.0/a.txt', 'out/a.js', 'web/.angular/cache/a.js', '.env', '.env.local', 'cfg/appsettings.Production.json', 'k/server.pem', 'logo.png', 'a.min.js'])
    assert.ok(isSkippedPath(p), p);
  for (const p of ['src/app.ts', 'README.md', 'appsettings.json', '.env.example', 'packages/core/index.ts', 'Program.cs'])
    assert.ok(!isSkippedPath(p), p);
});

test('extractCode : filtre le zip et garde la racine d’un dossier local', () => {
  const enc = new TextEncoder();
  const zip = zipSync({ 'app/main.ts': enc.encode('x'), 'app/bin/a.ts': enc.encode('x'), 'app/.env': enc.encode('K=1') });
  const dest = mkdtempSync(join(tmpdir(), 'folder-'));
  try {
    assert.equal(extractCode(zip, dest, { stripRoot: false }), 1);
    assert.ok(existsSync(join(dest, 'app', 'main.ts')));
    assert.ok(!existsSync(join(dest, 'app', '.env')));
  } finally {
    rmSync(dest, { recursive: true, force: true });
  }
});

const README = `# Mon Outil\n\n[![ci](https://x/y.svg)](https://x)\n\nOutil qui génère des vidéos à partir d'un dépôt.\n\n## Features\n\n- Rapide\n- Simple\n\n## Usage\n\nOn colle l'URL, on clique.\n\n\`\`\`sh\nnpm i\n\`\`\`\n`;

const res = (body, { status = 200, type = 'application/json' } = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': type } });

test('URL : GitHub, Azure DevOps, et rejet des autres hôtes', () => {
  assert.deepEqual(parseRepoUrl('https://github.com/o/r.git'), { kind: 'github', owner: 'o', repo: 'r' });
  assert.deepEqual(parseRepoUrl('https://org@dev.azure.com/org/proj/_git/r'), { kind: 'ado', org: 'org', project: 'proj', repo: 'r' });
  assert.deepEqual(parseRepoUrl('https://dev.azure.com/org/_git/r'), { kind: 'ado', org: 'org', project: 'r', repo: 'r' });
  for (const bad of ['http://github.com/o/r', 'https://evil.test/o/r', 'https://github.com/o', 'https://169.254.169.254/', 'nope'])
    assert.throws(() => parseRepoUrl(bad), /URL|pris en charge/);
});

test('describeRepo : champs tirés du README, sans le bruit', () => {
  const { fields, context } = describeRepo({ source: 'GitHub', url: 'https://github.com/o/r', name: 'r', description: '', isPublic: true, topics: ['video'], languages: ['JS'], team: ['ada'], readme: README });
  assert.equal(fields.title, 'Mon Outil');
  assert.match(fields.description, /^Outil qui génère/);
  assert.match(fields.features, /Rapide/);
  assert.equal(fields.useCase, "On colle l'URL, on clique.");
  assert.equal(fields.link, 'https://github.com/o/r');
  assert.match(context, /README du dépôt/);
});

test('dépôt privé : pas de lien prérempli', () => {
  const { fields } = describeRepo({ source: 'GitHub', url: 'u', name: 'r', description: 'd', isPublic: false, topics: [], languages: [], team: [], readme: '' });
  assert.equal(fields.link, '');
  assert.equal(fields.title, 'r');
});

test('GitHub : jeton envoyé en Bearer, 404 sans jeton demande un PAT', async () => {
  const seen = [];
  const f = async (url, { headers }) => {
    seen.push(headers.Authorization);
    if (url.endsWith('/readme')) return res(README, { type: 'text/plain' });
    if (url.endsWith('/languages')) return res({ JavaScript: 1 });
    if (url.includes('/contributors')) return res([{ type: 'User', login: 'ada' }, { type: 'Bot', login: 'dependabot' }]);
    return res({ name: 'r', html_url: 'https://github.com/o/r', private: true, description: 'desc', topics: [] });
  };
  const info = await fetchRepo('https://github.com/o/r', 'tok', f);
  assert.ok(seen.every((a) => a === 'Bearer tok'));
  assert.deepEqual([info.team, info.isPublic, info.languages], [['ada'], false, ['JavaScript']]);
  await assert.rejects(fetchRepo('https://github.com/o/r', '', async () => res({}, { status: 404 })), /PAT/);
  await assert.rejects(fetchRepo('https://github.com/o/r', 'bad', async () => res({}, { status: 401 })), /refusé/);
});

test('Azure DevOps : Basic avec PAT, page de connexion HTML = accès refusé', async () => {
  const f = async (url, { headers }) => {
    if (url.includes('/items')) return res(README, { type: 'text/plain' });
    assert.equal(headers.Authorization, `Basic ${Buffer.from(':tok').toString('base64')}`);
    return res({ name: 'r', project: { description: 'proj', visibility: 'private' } });
  };
  const info = await fetchRepo('https://dev.azure.com/org/p/_git/r', 'tok', f);
  assert.deepEqual([info.source, info.isPublic, info.description], ['Azure DevOps', false, 'proj']);
  await assert.rejects(fetchRepo('https://dev.azure.com/org/p/_git/r', '', async () => res('<html>', { status: 203, type: 'text/html' })), /PAT/);
});

test('erreur réseau : message neutre, sans le jeton', async () => {
  await assert.rejects(fetchRepo('https://github.com/o/r', 'secret', async () => { throw new Error('boom secret'); }), (e) => !/secret/.test(e.message));
});
