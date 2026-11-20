import { useEffect, useState, type ReactNode } from 'react';
import { fetchAdminStats, type AccountQuota, type AdminStats, type ModelStat } from './api';
import CountUp from './bits/CountUp';
import MagicBento, { type MagicBentoItem } from './bits/MagicBento';
import SplitText from './bits/SplitText';

const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 3 });
const money = (value: number | null) => (value === null ? '—' : euros.format(value));
const seconds = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s`);
const number = (value: number) => value.toLocaleString('fr-FR');
const day = (value: string | null) => (value ? new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');

const Compte = ({ value, suffix = '' }: { value: number; suffix?: string }) => (
  <CountUp to={value} duration={1.2} separator=" " suffix={suffix} trigger="view" />
);

function useColumns() {
  const query = '(max-width: 720px)';
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setNarrow(mq.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return narrow ? 2 : 4;
}

export function StatsView() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminStats().then(setStats).catch((e: Error) => setError(e.message));
  }, []);

  const totalCost = stats?.models.reduce((sum, m) => sum + m.cost.mid, 0) ?? 0;

  return (
    <>
      <div className="page-head">
        <SplitText tag="h1" text="Statistiques" splitType="chars" delay={30} duration={0.8} effect="flip" trigger="load" textAlign="left" />
        <p>Coûts et durées de génération, par modèle.</p>
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {!stats && !error && <div className="skeleton" style={{ height: 280 }} role="status" aria-label="Chargement des statistiques" />}
      {stats && <AccountSection account={stats.account} />}
      {stats && stats.totalRuns === 0 && <p className="note">Aucune génération enregistrée pour l’instant.</p>}

      {stats && stats.totalRuns > 0 && (
        <>
          <div className="stats-total">
            <div>
              <strong>
                <Compte value={stats.totalRuns} />
              </strong>
              <span>générations</span>
            </div>
            <div>
              <strong>{money(totalCost)}</strong>
              <span>coût estimé au total</span>
            </div>
          </div>
          <p className="note">
            Les coûts sont calculés à partir des tokens réellement consommés et des tarifs publics, avec une marge de ±
            {Math.round(stats.spread * 100)} %.
          </p>
          {stats.models.map((model) => (
            <ModelSection key={model.id} model={model} />
          ))}
        </>
      )}
    </>
  );
}

function AccountSection({ account }: { account: AdminStats['account'] }) {
  const quotas: AccountQuota[] = account.quotas ?? [];
  return (
    <section className="stats-model" aria-labelledby="stats-compte">
      <h2 id="stats-compte">Compte Copilot</h2>
      <p className="note">Compte dont le jeton sert à Wake (WAKE_GITHUB_TOKEN). Quotas lus à l’instant.</p>
      {account.error && (
        <p className="alert" role="alert">
          Quotas indisponibles : {account.error}
        </p>
      )}
      {!account.error && (
        <table className="stats-steps">
          <thead>
            <tr>
              <th scope="col">Quota</th>
              <th scope="col">Inclus</th>
              <th scope="col">Utilisé</th>
              <th scope="col">Restant</th>
              <th scope="col">Dépassement</th>
              <th scope="col">Réinitialisation</th>
            </tr>
          </thead>
          <tbody>
            {quotas.map((quota) => (
              <tr key={quota.key}>
                <td>{quota.label}</td>
                <td>{quota.unlimited ? 'Illimité' : number(quota.included)}</td>
                <td>{number(quota.used)}</td>
                <td>{quota.unlimited ? '—' : `${Math.round(quota.remainingPercent)} %`}</td>
                <td>{quota.overage > 0 ? number(quota.overage) : '—'}</td>
                <td>{day(quota.resetDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

const kpi = (id: string, value: ReactNode, label: string, extra: Partial<MagicBentoItem> = {}): MagicBentoItem => ({
  id,
  content: (
    <div className="kpi">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  ),
  ...extra,
});

function ModelSection({ model }: { model: ModelStat }) {
  const columns = useColumns();
  const items: MagicBentoItem[] = [
    kpi(
      'cout',
      money(model.cost.mid),
      `Coût total estimé · fourchette ${money(model.cost.low)} – ${money(model.cost.high)}`,
      { colSpan: 2 },
    ),
    kpi('runs', <Compte value={model.runs} />, 'Générations'),
    kpi('reussite', model.successRate === null ? '—' : <Compte value={Math.round(model.successRate * 100)} suffix=" %" />, 'Réussite'),
    kpi('echecs', <Compte value={model.failed} />, 'Échecs'),
    kpi('cout-run', money(model.costPerRun), 'Coût moyen par génération'),
    kpi('duree', seconds(model.averageDurationMs), 'Durée moyenne'),
    kpi('appels', <Compte value={model.apiCalls} />, 'Appels API'),
    kpi('duree-appel', seconds(model.averageApiMs), 'Durée moyenne d’un appel'),
    kpi('tokens', `${number(model.inputTokens)} / ${number(model.outputTokens)}`, 'Tokens entrée / sortie', { colSpan: columns === 4 ? 3 : 2 }),
  ];

  return (
    <section className="stats-model" aria-labelledby={`stats-${model.id}`}>
      <h2 id={`stats-${model.id}`}>{model.name}</h2>
      <MagicBento
        items={items}
        columns={columns}
        rowHeight={120}
        gap={10}
        radius={18}
        theme="dark"
        glowColor="#ffb547"
        textAutoHide={false}
        enableBorderGlow
        enableSpotlight
        spotlightRadius={260}
      />

      <h3>Durée moyenne par étape</h3>
      <table className="stats-steps">
        <thead>
          <tr>
            <th scope="col">Étape</th>
            <th scope="col">Durée moyenne</th>
            <th scope="col">Mesures</th>
          </tr>
        </thead>
        <tbody>
          {model.steps.map((step) => (
            <tr key={step.label}>
              <td>{step.label}</td>
              <td>{seconds(step.averageMs)}</td>
              <td>{number(step.count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
