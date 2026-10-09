export const parseOrigins = (value) =>
  String(value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

export function buildManifest({ origins, version }) {
  const patterns = [
    ...new Set(
      origins.map((o) => {
        const u = new URL(o);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error(`Origine de Studio invalide : ${o}`);
        if (u.protocol === 'http:' && !LOOPBACK.has(u.hostname)) throw new Error(`Origine de Studio invalide (http n’est accepté que pour localhost) : ${o}`);
        return `${u.origin}/*`;
      }),
    ),
  ];
  if (!patterns.length) throw new Error('Au moins une origine de Studio est nécessaire (STUDIO_ORIGINS).');
  return {
    manifest_version: 3,
    name: 'TeamSpark — visite guidée',
    version,
    minimum_chrome_version: '120',
    description: 'Enregistre une visite guidée d’un site pour la présenter dans TeamSpark Studio.',
    permissions: ['scripting', 'storage'],
    host_permissions: patterns,
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    background: { service_worker: 'background.js' },
    content_scripts: [{ matches: patterns, js: ['relay.js'], run_at: 'document_start' }],
  };
}