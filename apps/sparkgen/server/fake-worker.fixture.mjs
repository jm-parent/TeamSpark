// Fake worker de test : token sur la 1re ligne de stdin, réponses du modèle scriptées via SPARKGEN_FAKE_REPLIES (tableau JSON).
import { createInterface } from 'node:readline';
import { runWorker } from './worker.mjs';

const replies = JSON.parse(process.env.SPARKGEN_FAKE_REPLIES ?? '[]');
const emit = (ev) => process.stdout.write(JSON.stringify(ev) + '\n');
const token = await new Promise((res) => createInterface({ input: process.stdin }).once('line', res));

const ask = async () => {
  if (!replies.length) throw new Error('Plus de réponse scriptée.');
  return replies.shift();
};

try {
  await runWorker({
    mode: process.env.SPARKGEN_MODE,
    jobDir: process.env.SPARKGEN_JOB_DIR,
    token: token.trim(),
    ask,
    emit,
  });
  process.exit(0);
} catch {
  process.exit(1);
}
