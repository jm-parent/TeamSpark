// Contrôle qualité automatique après un job : qa.py tourne côté worker, pas seulement dans la consigne de l'agent.
// Un FAIL est rapporté dans out/qa.txt, il ne bloque pas la livraison.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const QA_TEXT = 'qa.txt';
const QA_JSON = 'qa.json';
const QA_TIMEOUT_MS = 5 * 60_000;

function runCommand(args, { cwd, timeout }) {
  return new Promise((resolve) => {
    const child = spawn('uv', args, { cwd, timeout, windowsHide: true });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('error', (err) => resolve({ code: -1, output: `${output}${err.message}\n` }));
    child.on('close', (code) => resolve({ code, output }));
  });
}

// Le slug vient de l'agent : on prend le premier dossier <slug>-alive/ du job.
export async function runQa({ jobDir, skillDir, sourcePath, run = runCommand }) {
  const entry = (await readdir(jobDir, { withFileTypes: true }).catch(() => [])).find(
    (e) => e.isDirectory() && e.name.endsWith('-alive'),
  );
  const outDir = join(jobDir, 'out');
  if (!entry) {
    await writeFile(join(outDir, QA_TEXT), 'Aucun projet *-alive/ : contrôle qualité non lancé.\n');
    return { ran: false, fails: 0 };
  }

  const project = join(jobDir, entry.name);
  const slug = entry.name.slice(0, -'-alive'.length);
  const src = join(project, 'src');
  const encode = join(project, `${slug}.encode.json`);
  const jsonPath = join(outDir, QA_JSON);
  const args = [
    'run', '--quiet', '--script', join(skillDir, 'scripts', 'qa.py'),
    join(src, 'frames'), '--src', src, '--json', jsonPath,
  ];
  if (existsSync(encode)) args.push('--encode', encode);
  if (sourcePath) args.push('--source', sourcePath);

  const { code, output } = await run(args, { cwd: jobDir, timeout: QA_TIMEOUT_MS });
  await writeFile(join(outDir, QA_TEXT), `${output}\n(code de sortie ${code})\n`);

  const items = await readFile(jsonPath, 'utf8').then(JSON.parse, () => []);
  const fails = items.filter((item) => item.level === 'FAIL').length;
  return { ran: true, code, fails };
}
