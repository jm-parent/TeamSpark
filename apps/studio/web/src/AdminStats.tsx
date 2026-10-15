import { useEffect, useState } from 'react';
import { bytes, duration, eur, int, percent } from './format';

type StepStat = { id: string; ms: number | null; inputTokens: number | null; outputTokens: number | null };
type Stat = {
  n: number;
  done: number;
  successRate: number | null;
  ms: { avg: number | null; median: number | null; p90: number | null };
  steps: StepStat[];
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  tokensPer20s: number | null;
  aiu: number | null;
  eur: number | null;
  videoSeconds: number | null;
  videoBytes: number | null;
  zipBytes: number | null;
};
type Stats = {
  days: number;
  total: number;
  kind: 'video' | 'analyze';
  estimate: { tokensPer20s: number };
  overall: Stat;
  dimensions: Record<string, (Stat & { key: string })[]>;
};

const DIMENSIONS: Record<string, string> = {
  duration: 'Durée demandée',
  model: 'Modèle',
  logoMode: 'Logo',
  screens: 'Nombre de captures',
  context: 'Contexte du dépôt',
  imageUsage: 'Présence des médias',
  language: 'Langue',
  engine: 'Moteur',
};
const STEP_LABELS: Record<string, string> = { logo: 'Logo', plan: 'Scénario', 'video-compose': 'Composition', 'video-render': 'Rendu', package: 'Archive', analyse: 'Analyse' };
const stepLabel = (id: string) => STEP_LABELS[id] ?? id;

// Moyennes de génération par paramètre, pour recalibrer les estimations (server/pricing.mjs) ; réservé aux administrateurs.
export default function AdminStats({ onBack }: { onBack: () => void }) {
  const [days, setDays] = useState(30);
  const [kind, setKind] = useState<'video' | 'analyze'>('video');
  const [dim, setDim] = useState('duration');
  const [stats, setStats] = useState<Stats>();
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
    fetch(`/api/admin/stats?days=${days}&kind=${kind}`)
      .then(async (r) => (r.ok ? r.json() : Promise.reject(new Error((await r.json().catch(() => ({}))).error ?? 'Erreur inattendue.'))))
      .then(setStats)
      .catch((e: Error) => setError(e.message));
  }, [days, kind]);

  const o = stats?.overall;
  const stepIds = o?.steps.map((s) => s.id) ?? [];
  const gap = o?.tokensPer20s ? Math.round((o.tokensPer20s / stats!.estimate.tokensPer20s - 1) * 100) : undefined;

  return (
    <section className="card stats">
      <h2>Statistiques de génération</h2>
      <p className="note">
        Enregistrements anonymes (paramètres, durées, tokens), conservés un an, indépendants de l'historique des utilisateurs. Moyennes calculées sur les générations réussies.
      </p>

      <div className="stats-bar">
        <label>
          Période
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[7, 30, 90, 365].map((d) => <option key={d} value={d}>{d} jours</option>)}
          </select>
        </label>
        <label>
          Type
          <select value={kind} onChange={(e) => setKind(e.target.value as 'video' | 'analyze')}>
            <option value="video">Générations vidéo</option>
            <option value="analyze">Analyses</option>
          </select>
        </label>
        <a className="btn ghost" href={`/api/admin/stats.csv?days=${days}`} download>Exporter en CSV</a>
      </div>

      {error && <p className="note" role="alert">{error}</p>}
      {stats && !o?.n && <p className="note">Aucune donnée sur cette période.</p>}

      {o && o.n > 0 && (
        <>
          <dl className="stats-kpis">
            <div><dt>Générations</dt><dd>{o.n} <small>({percent(o.successRate)} réussies)</small></dd></div>
            <div><dt>Durée moyenne</dt><dd>{duration(o.ms.avg)} <small>médiane {duration(o.ms.median)} · p90 {duration(o.ms.p90)}</small></dd></div>
            <div><dt>Tokens moyens</dt><dd>{int(o.totalTokens)} <small>entrée {int(o.inputTokens)} · sortie {int(o.outputTokens)}</small></dd></div>
            {kind === 'video' && (
              <div>
                <dt>Tokens / 20 s de vidéo</dt>
                <dd>{int(o.tokensPer20s)} <small>hypothèse actuelle {int(stats!.estimate.tokensPer20s)}{gap != null ? ` (${gap > 0 ? '+' : ''}${gap} %)` : ''}</small></dd>
              </div>
            )}
            <div><dt>Coût moyen (estimation API)</dt><dd>{eur(o.eur)} <small>{o.aiu != null ? `${o.aiu.toLocaleString('fr-FR', { maximumFractionDigits: 3 })} AIU` : ''}</small></dd></div>
            {kind === 'video' && <div><dt>Poids moyen</dt><dd>zip {bytes(o.zipBytes)} <small>vidéo {bytes(o.videoBytes)}</small></dd></div>}
          </dl>

          <h3>Par étape</h3>
          <div className="stats-scroll">
            <table className="stats-table">
              <thead><tr><th>Étape</th><th>Durée moy.</th><th>Tokens entrée</th><th>Tokens sortie</th></tr></thead>
              <tbody>
                {o.steps.map((s) => (
                  <tr key={s.id}><td>{stepLabel(s.id)}</td><td>{duration(s.ms)}</td><td>{int(s.inputTokens)}</td><td>{int(s.outputTokens)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>

          {kind === 'video' && (
            <>
              <h3>Par paramètre</h3>
              <div className="stats-tabs" role="tablist">
                {Object.entries(DIMENSIONS).map(([k, label]) => (
                  <button key={k} type="button" role="tab" aria-selected={dim === k} className={dim === k ? 'on' : ''} onClick={() => setDim(k)}>{label}</button>
                ))}
              </div>
              <div className="stats-scroll">
                <table className="stats-table">
                  <thead>
                    <tr>
                      <th>{DIMENSIONS[dim]}</th><th>N</th><th>Réussite</th><th>Durée moy.</th><th>Médiane</th><th>p90</th>
                      {stepIds.map((id) => <th key={id}>{stepLabel(id)}</th>)}
                      <th>Tokens moy.</th><th>Tokens / 20 s</th><th>Coût moy.</th><th>Zip moy.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats!.dimensions[dim]?.map((g) => (
                      <tr key={g.key}>
                        <td>{g.key}</td><td>{g.n}</td><td>{percent(g.successRate)}</td>
                        <td>{duration(g.ms.avg)}</td><td>{duration(g.ms.median)}</td><td>{duration(g.ms.p90)}</td>
                        {stepIds.map((id) => <td key={id}>{duration(g.steps.find((s) => s.id === id)?.ms)}</td>)}
                        <td>{int(g.totalTokens)}</td><td>{int(g.tokensPer20s)}</td><td>{eur(g.eur)}</td><td>{bytes(g.zipBytes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
      <button type="button" className="btn ghost" onClick={onBack}>Retour</button>
    </section>
  );
}
