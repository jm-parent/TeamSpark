import { DefaultAzureCredential } from '@azure/identity';

// Repli pour les comptes sans GitHub Copilot : modèle Azure AI Foundry, authentifié par l'identité managée (aucune clé).
// Le palier (identifiant de pricing.mjs, affiché et enregistré) et le déploiement (appelé) sont distincts.
export const FOUNDRY_TIER = 'claude-haiku-5.5';
export const FOUNDRY_DEPLOYMENT = 'gpt-6-luna';
// Valeur portée par `user.token` à la place du jeton GitHub : les sessions savent ainsi quel moteur utiliser.
export const FOUNDRY_TOKEN = 'foundry:managed-identity';
const SCOPE = 'https://cognitiveservices.azure.com/.default';

export const isFoundryToken = (token) => token === FOUNDRY_TOKEN;

export const foundryEnabled = (env = process.env) => Boolean(env.FOUNDRY_ENDPOINT);

let credential;
export const azureCredential = () => (credential ??= new DefaultAzureCredential());

export function foundryProvider(env = process.env) {
  if (!env.FOUNDRY_ENDPOINT) throw new Error('Foundry non configuré.');
  const cred = azureCredential();
  return {
    type: 'azure',
    baseUrl: env.FOUNDRY_ENDPOINT.replace(/\/+$/, ''),
    wireApi: env.FOUNDRY_WIRE_API === 'completions' ? 'completions' : 'responses',
    bearerTokenProvider: async () => (await cred.getToken(SCOPE)).token, // la lib met le jeton en cache
  };
}

// Options de session communes : provider Foundry ou jeton GitHub selon le moteur.
export const authOptions = (token, env = process.env) =>
  isFoundryToken(token) ? { provider: foundryProvider(env), model: FOUNDRY_DEPLOYMENT } : { gitHubToken: token };
