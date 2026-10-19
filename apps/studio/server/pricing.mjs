export const USD_TO_EUR = 0.89;

// [entrée, sortie] en USD par million de tokens (tarifs API standard, hors cache).
export const API_RATES_USD_PER_MILLION = {
  'gpt-6-luna': [0.1, 0.5],
  'gpt-6-sol': [2, 10],
  'gpt-6.1-sol': [2, 10],
  'gpt-6-astra': [10, 50],
  'gpt-5.6-luna': [0.2, 1.2],
  'gpt-5.6-terra': [2, 12],
  'gpt-5.6-sol': [4, 20],
  'gpt-5.4-mini': [0.75, 4.5],
  'gpt-5.4': [2.5, 15],
  'gpt-5.3-codex': [1.75, 14],
  'gpt-5-mini': [0.25, 2],
  'gpt-5-nano': [0.05, 0.4],
  'gpt-5': [1.25, 10],
  'claude-haiku-4.5': [1, 5],
  'claude-haiku-5.5': [0.1, 0.5],
  'claude-sonnet-4.5': [3, 15],
  'claude-sonnet-4.6': [3, 15],
  'claude-sonnet-5': [2, 10],
  'claude-sonnet-5.5': [2, 10],
  'claude-opus-4.5': [5, 25],
  'claude-opus-4.6': [5, 25],
  'claude-opus-4.7': [5, 25],
  'claude-opus-4.8': [5, 25],
  'claude-opus-5': [5, 25],
  'claude-opus-5.5': [4, 20],
  'gemini-2.5-flash-lite': [0.1, 0.4],
  'gemini-2.5-flash': [0.3, 2.5],
  'gemini-2.5-pro': [1.25, 10],
  'gemini-3.1-flash-lite': [0.25, 1.5],
  'gemini-3.8-flash': [0.75, 3.75],
  'gemini-3.1-pro': [2, 12],
};

// Les trois seuls choix proposés ; `skill` = commande lancée par spark-gen.
export const TIERS = [
  { id: 'claude-haiku-5.5', name: 'Peu coûteux', skill: 'brag' },
  { id: 'claude-sonnet-5.5', name: 'Moyennement coûteux', skill: 'brag' },
  { id: 'claude-opus-5.5', name: 'Très coûteux', skill: 'brag-slim' },
];
export const TOP_TIER = TIERS.at(-1).id;
export const DEFAULT_TIER = 'claude-sonnet-5.5';
export const tierFor = (model) => TIERS.find((t) => t.id === model);

// Hypothèses provisoires de consommation, à recalibrer sur des générations réelles.
export const ESTIMATE = {
  tokensPer20s: 1_400_000,
  logoFactor: 1.05,
  analysisTokens: 600_000,
  inputShare: 0.9,
  spread: 0.3,
};

export const ratesFor = (model) => {
  const key = String(model ?? '').trim().toLowerCase().split('/').at(-1).replace(/\s+/g, '-');
  return Object.hasOwn(API_RATES_USD_PER_MILLION, key) ? API_RATES_USD_PER_MILLION[key] : undefined;
};

// Prix moyen en € par million de tokens, selon la répartition entrée/sortie supposée.
export const blendedEurPerMillion = (model) => {
  const rates = ratesFor(model);
  if (!rates) return undefined;
  return (ESTIMATE.inputShare * rates[0] + (1 - ESTIMATE.inputShare) * rates[1]) * USD_TO_EUR;
};

export const estimateTokens = ({ duration, logoAi = false, analysis = false }) =>
  ESTIMATE.tokensPer20s * (duration / 20) * (logoAi ? ESTIMATE.logoFactor : 1) + (analysis ? ESTIMATE.analysisTokens : 0);

export const estimateEur = (model, params) => {
  const price = blendedEurPerMillion(model);
  if (price === undefined) return undefined;
  const eur = (estimateTokens(params) / 1_000_000) * price;
  return { tokens: estimateTokens(params), eur, low: eur * (1 - ESTIMATE.spread), high: eur * (1 + ESTIMATE.spread) };
};
