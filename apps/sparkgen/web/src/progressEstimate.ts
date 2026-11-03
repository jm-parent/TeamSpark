// Avancement estimé entre deux étapes réelles : il suit la durée moyenne d’une séquence, sans jamais atteindre l’étape suivante.
// Le plafond de 95 % évite que 1 - e^(-t) s’arrondisse à 1 pour de grands t.
const CAP = 0.95;

export function creepPercent(from: number, to: number, elapsedMs: number, averageMs: number | null | undefined): number {
  if (averageMs == null || !(averageMs > 0) || !(elapsedMs > 0)) return from;
  const ratio = Math.min(1 - Math.exp(-elapsedMs / averageMs), CAP);
  return from + (to - from) * ratio;
}
