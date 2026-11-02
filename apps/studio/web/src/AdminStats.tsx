import { useEffect, useState } from 'react';
import { withBase } from './base';
import { bytes, duration, eur, eurFine, int, percent } from './format';
import { Card, DailyBars, Kpi, RenderTierBars, StepDonut, TierCard, TokenBars, useReveal, type Day, type TierStat } from './StatsDashboard';
import { Button } from '@sparks/ui/Button';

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
  tiers: TierStat[];
  daily: Day[];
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
const STEP_LABELS: Record<string, string> = { logo: 'Logo', plan: 'Scénario', fiche: 'Fiche', 'video-compose': 'Composition', 'video-render': 'Rendu', package: 'Archive', analyse: 'Analyse' };
const stepLabel = (id: string) => STEP_LABELS[id] ?? id;
const PERIODS = [7, 30, 90, 365];

// Tableau de bord des générations, pour recalibrer les estimations (server/pricing.mjs) ; réservé aux administrateurs.
export default function AdminStats({ onBack }: { onBack: () => void }) {
  const [days, setDays] = useState(30);
  const [kind, setKind] = useState<'video' | 'analyze'>('video');
  const [dim, setDim] = useState('duration');
  const [stats, setStats] = useState<Stats>();
  const [error, setError] = useState('');
  const on = useReveal(stats);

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
  const maxEur = Math.max(0, ...(stats?.tiers.map((t) => t.eurPer20s ?? 0) ?? []));
  const ms = (v: number | null) => duration(v);
  const num = (v: number | null) => int(v == null ? null : Math.round(v));

  return (
    <section className="dash">
      <header className="dash-head">
        <div>
          <h2>Statistiques de génération</h2>
          <p>Enregistrements anonymes conservés un an, indépendants de l'historique des utilisateurs. Moyennes sur les générations réussies.</p>
        </div>
        <div className="dash-controls">
          <div className="dash-seg" role="group" aria-label="Période">
            {PERIODS.map((d) => (
              <button key={d} type="button" className={d === days ? 'on' : ''} aria-pressed={d === days} onClick={() => setDays(d)}>{d} j</button>
            ))}
          </div>
          <div className="dash-seg" role="group" aria-label="Type">
            <button type="button" className={kind === 'video' ? 'on' : ''} aria-pressed={kind === 'video'} onClick={() => setKind('video')}>Vidéos</button>
            <button type="button" className={kind === 'analyze' ? 'on' : ''} aria-pressed={kind === 'analyze'} onClick={() => setKind('analyze')}>Analyses</button>
          </div>
          <a className="btn ghost" href={withBase(`/api/admin/stats.csv?days=${days}`)} download>CSV</a>
        </div>
      </header>

      {error && <p className="note" role="alert">{error}</p>}
      {!stats && !error && <p className="note">Chargement…</p>}
      {stats && !o?.n && <p className="note">Aucune donnée sur cette période.</p>}

      {stats && o && o.n > 0 && (
        <>
          <div className="dash-kpis">
            <Kpi i={0} label="Générations" value={o.n} fmt={num} sub={`${percent(o.successRate)} réussies`} ring={{ value: o.successRate, on }} />
            <Kpi i={1} label="Durée moyenne" value={o.ms.avg} fmt={ms} sub={`médiane ${duration(o.ms.median)} · p90 ${duration(o.ms.p90)}`} />
            <Kpi i={2} label="Coût moyen" value={o.eur} fmt={eur} sub={o.aiu != null ? `${o.aiu.toLocaleString('fr-FR', { maximumFractionDigits: 3 })} AIU` : 'estimation API'} />
            {kind === 'video' ? (
              <Kpi i={3} label="Tokens / 20 s" value={o.tokensPer20s} fmt={num} sub={`hypothèse ${int(stats.estimate.tokensPer20s)}${gap != null ? ` (${gap > 0 ? '+' : ''}${gap} %)` : ''}`} />
            ) : (
              <Kpi i={3} label="Tokens moyens" value={o.totalTokens} fmt={num} sub={`entrée ${int(o.inputTokens)} · sortie ${int(o.outputTokens)}`} />
            )}
            {kind === 'video' && <Kpi i={4} label="Poids moyen" value={o.zipBytes} fmt={bytes} sub={`vidéo ${bytes(o.videoBytes)}`} />}
          </div>

          {kind === 'video' && (
            <div className="dash-stack">
              <Card i={5} title="Coût moyen par 20 s de vidéo" hint="Par modèle de coût, estimation au tarif API standard.">
                <div className="dash-tiers">
                  {stats.tiers.map((t, k) => <TierCard key={t.id} tier={t} max={maxEur} on={on} fmt={(v) => eurFine(v)} i={k} />)}
                </div>
              </Card>
              <Card i={6} title="Tokens par 20 s de vidéo" hint="Entrée et sortie, par modèle de coût.">
                <TokenBars tiers={stats.tiers} hypothesis={stats.estimate.tokensPer20s} on={on} fmt={num} />
              </Card>
              <Card i={7} title="Temps de rendu pour 20 s de vidéo, par modèle" hint="Durée moyenne du rendu vidéo ramenée à 20 s de vidéo, sur les générations réussies.">
                <RenderTierBars tiers={stats.tiers} on={on} fmtMs={ms} />
              </Card>
            </div>
          )}

          <div className="dash-grid">
            <Card i={8} title="Activité" hint={`Générations par jour sur ${days} jours (UTC).`}>
              <DailyBars daily={stats.daily} days={days} on={on} />
            </Card>
            <Card i={9} title="Temps par étape" hint="Durée moyenne d'une génération.">
              <StepDonut steps={o.steps} label={stepLabel} on={on} fmtMs={ms} />
            </Card>
          </div>

          <Card i={10} title="Détail par étape">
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
          </Card>

          {kind === 'video' && (
            <Card i={11} title="Par paramètre">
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
                    {stats.dimensions[dim]?.map((g) => (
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
            </Card>
          )}
        </>
      )}
      <div><Button type="button" appearance="ghost" onClick={onBack}>Retour</Button></div>
    </section>
  );
}
