import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAgentServer } from './server.mjs';
import { RunManager } from './runs.mjs';
import { parseOrigins } from './validate.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.AGENT_PORT ?? 5199);
const origins = parseOrigins(process.env.STUDIO_ORIGINS ?? 'http://localhost:5170,http://localhost:5173');

// Les dossiers de run restent d'une session à l'autre seulement après un arrêt brutal : on les purge.
await fs.rm(path.join(root, '.runs'), { recursive: true, force: true });

const manager = new RunManager({ root });
createAgentServer({ origins, manager }).listen(port, '127.0.0.1', () => {
  console.log(`TestFlow agent prêt sur http://127.0.0.1:${port} (origines : ${[...origins].join(', ')})`);
});
