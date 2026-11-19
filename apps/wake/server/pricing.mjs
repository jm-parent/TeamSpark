// Tarifs indicatifs (dollars par million de jetons, entrée et sortie), convertis en euros.
// Le coût affiché est une estimation : fourchette de ±SPREAD autour de la valeur centrale.
export const USD_TO_EUR = 0.89;
export const SPREAD = 0.3;

const RATES_USD_PER_MILLION = {
  'claude-haiku-5.5': { input: 0.1, output: 0.5 },
  'claude-sonnet-5.5': { input: 2, output: 10 },
  'claude-opus-5.5': { input: 4, output: 20 },
};

// Le SDK peut renvoyer un nom de modèle absent des tarifs (ex. claude-sonnet-5) : on retombe alors sur le modèle de la génération.
export function costEur(model, inputTokens = 0, outputTokens = 0, fallbackModel = null) {
  const rate = RATES_USD_PER_MILLION[model] ?? RATES_USD_PER_MILLION[fallbackModel];
  if (!rate) return { low: 0, mid: 0, high: 0 };
  const mid = ((inputTokens * rate.input + outputTokens * rate.output) / 1_000_000) * USD_TO_EUR;
  return { low: mid * (1 - SPREAD), mid, high: mid * (1 + SPREAD) };
}
