// Faux worker pour runner.salvage.test.mjs : produit un logo puis échoue, comme un rendu interrompu.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.env.STUDIO_JOB_DIR;
mkdirSync(join(dir, 'assets'), { recursive: true });
writeFileSync(join(dir, 'assets', 'logo.svg'), '<svg/>');
console.log(JSON.stringify({ type: 'usage', data: { model: 'gpt-6-luna', inputTokens: 100, outputTokens: 10 } }));
console.log(JSON.stringify({ type: 'warning', text: 'La génération interrompue : délai' }));
console.log(JSON.stringify({ type: 'error', message: 'Génération incomplète : délai' }));
process.exit(1);
