import http from 'node:http';
import { HttpError, LIMITS, validateRun } from './validate.mjs';

const HOST = /^(127\.0\.0\.1|localhost)(:\d+)?$/;
const RUN_PATH = /^\/runs\/([a-f0-9]{16})(?:\/(login|continue))?$/;

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

function readBody(req, max) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) {
        reject(new HttpError(413, 'Requête trop volumineuse.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createAgentServer({ origins, manager }) {
  return http.createServer(async (req, res) => {
    try {
      if (!HOST.test(req.headers.host ?? '')) throw new HttpError(403, 'Hôte non autorisé.');

      const origin = req.headers.origin;
      if (origin !== undefined && !origins.has(origin)) throw new HttpError(403, 'Origine non autorisée.');
      const cors = origin
        ? {
            'Access-Control-Allow-Origin': origin,
            'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
            'Access-Control-Allow-Private-Network': 'true',
            Vary: 'Origin',
          }
        : {};

      if (req.method === 'OPTIONS') {
        res.writeHead(204, cors);
        return res.end();
      }

      const url = new URL(req.url, 'http://127.0.0.1');
      if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true }, cors);

      // Hors santé, seul un navigateur connu (origine autorisée) peut piloter l'agent.
      if (!origin) throw new HttpError(403, 'Origine manquante.');

      if (req.method === 'POST' && url.pathname === '/runs') {
        if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
          throw new HttpError(415, 'Content-Type application/json attendu.');
        }
        const raw = await readBody(req, LIMITS.bodyBytes);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          throw new HttpError(400, 'JSON invalide.');
        }
        const input = validateRun(body);
        const run = manager.start({ ...input, uploadOrigin: origin });
        return send(res, 202, { runId: run.id }, cors);
      }

      const m = url.pathname.match(RUN_PATH);
      if (!m) throw new HttpError(404, 'Route inconnue.');
      const [, id, action] = m;

      if (req.method === 'GET' && !action) return send(res, 200, manager.view(manager.get(id)), cors);
      if (req.method === 'POST' && action === 'login') return send(res, 200, await manager.openLogin(id), cors);
      if (req.method === 'POST' && action === 'continue') return send(res, 200, await manager.continueRun(id), cors);
      if (req.method === 'DELETE' && !action) return send(res, 200, await manager.cancel(id), cors);

      throw new HttpError(405, 'Méthode non autorisée.');
    } catch (err) {
      if (err instanceof HttpError) return send(res, err.status, { error: err.message }, {});
      console.error('[testflow-agent]', err);
      return send(res, 500, { error: 'Erreur interne de l’agent.' }, {});
    }
  });
}
