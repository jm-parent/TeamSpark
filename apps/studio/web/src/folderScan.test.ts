import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unzipSync } from 'fflate';
import { SCAN_LIMITS, scanFolder, zipFiles, type DirH, type FileH } from './folderScan.ts';

type Tree = { [name: string]: Tree | string | Uint8Array };

const enc = new TextEncoder();
const fake = (name: string, tree: Tree, opened: string[] = []): DirH => ({
  kind: 'directory',
  name,
  async *values() {
    opened.push(name);
    for (const [n, v] of Object.entries(tree)) {
      if (typeof v === 'string' || v instanceof Uint8Array) {
        const data = typeof v === 'string' ? enc.encode(v) : v;
        yield { kind: 'file', name: n, getFile: async () => ({ size: data.length, arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.length) as ArrayBuffer }) } satisfies FileH;
      } else yield fake(n, v, opened);
    }
  },
});

test('scan : ignore les dossiers de build sans les ouvrir, les secrets et les binaires', async () => {
  const opened: string[] = [];
  const root = fake(
    'src',
    {
      'index.ts': 'x',
      '.env': 'SECRET=1',
      'logo.png': 'png',
      'blob.dat': new Uint8Array([1, 0, 2]),
      app: { 'main.ts': 'y', Bin: { 'a.dll': 'z' } },
      node_modules: { pkg: { 'i.js': 'z' } },
      obj: { 'o.cs': 'z' },
      Release: { 'r.cs': 'z' },
    },
    opened,
  );
  const r = await scanFolder(root);
  assert.deepEqual([...r.files.keys()].sort(), ['app/main.ts', 'index.ts']);
  assert.deepEqual(r.ignoredDirs, ['Bin', 'Release', 'node_modules', 'obj']);
  assert.ok(!opened.some((n) => ['node_modules', 'obj', 'Release', 'Bin'].includes(n)));
  assert.ok(!r.truncated);
  assert.deepEqual(Object.keys(unzipSync(zipFiles(r.files))).sort(), ['app/main.ts', 'index.ts']);
});

test('scan : plafond de fichiers, README gardé avant le reste, signalé tronqué', async () => {
  const tree: Tree = {};
  for (let i = 0; i < SCAN_LIMITS.files + 5; i++) tree[`f${i}.ts`] = 'x';
  tree['README.md'] = '# hi';
  const r = await scanFolder(fake('src', tree));
  assert.equal(r.files.size, SCAN_LIMITS.files);
  assert.ok(r.files.has('README.md'));
  assert.ok(r.truncated);
});

test('scan : annulation', async () => {
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(scanFolder(fake('src', { 'a.ts': 'x' }), { signal: ac.signal }));
});
