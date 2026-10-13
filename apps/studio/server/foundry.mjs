import { DefaultAzureCredential } from '@azure/identity';

// Repli pour les comptes sans GitHub Copilot : modèle Azure AI Foundry, authentifié par l'identité managée (aucune clé).
export const FOUNDRY_MODEL = 'gpt-6-luna'; // nom du déploiement Foundry = identifiant du palier dans pricing.mjs
// Valeur portée par `user.token` à la place du jeton GitHub : les sessions savent ainsi quel moteur utiliser.
export const FOUNDRY_TOKEN = 'foundry:managed-identity';
const SCOPE = 'https://cognitiveservices.azure.com/.default';

export const isFoundryToken = (token) => token === FOUNDRY_TOKEN;

// FOUNDRY_ALLOWED_LOGINS (logins GitHub séparés par des virgules) : vide = tous les comptes connectés.
export const foundryAllowed = (login, env = process.env) => {
  if (!env.FOUNDRY_ENDPOINT) return false;
  const list = String(env.FOUNDRY_ALLOWED_LOGINS ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return !list.length || list.includes(String(login ?? '').toLowerCase());
};

let credential;

export function foundryProvider(env = process.env) {
  if (!env.FOUNDRY_ENDPOINT) throw new Error('Foundry non configuré.');
  credential ??= new DefaultAzureCredential();
  return {
    type: 'azure',
    baseUrl: env.FOUNDRY_ENDPOINT.replace(/\/+$/, ''),
    wireApi: env.FOUNDRY_WIRE_API === 'completions' ? 'completions' : 'responses',
    bearerTokenProvider: async () => (await credential.getToken(SCOPE)).token, // la lib met le jeton en cache
  };
}

// Options de session communes : provider Foundry ou jeton GitHub selon le moteur.
export const authOptions = (token, env = process.env) =>
  isFoundryToken(token) ? { provider: foundryProvider(env), model: FOUNDRY_MODEL } : { gitHubToken: token };
