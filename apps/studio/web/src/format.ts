const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const eurf = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const duration = (ms?: number | null) => {
  if (ms == null) return '–';
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
};
export const int = (n?: number | null) => (n == null ? '–' : nf.format(n));
export const eur = (n?: number | null) => (n == null ? '–' : eurf.format(n));
// Petits montants (coût par 20 s) : jusqu'à 3 décimales.
const eurFinef = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 3 });
export const eurFine = (n?: number | null) => (n == null ? '–' : eurFinef.format(n));
export const percent = (n?: number | null) => (n == null ? '–' : `${Math.round(n * 100)} %`);
export const bytes = (n?: number | null) => (n == null ? '–' : n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);
