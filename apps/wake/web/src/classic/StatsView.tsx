import { useEffect, useState } from 'react';
import { fetchAdminStats, type AccountQuota, type AdminStats, type ModelStat } from '../api';

const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 3 });
const money = (value: number | null) => (value === null ? '—' : euros.format(value));
const seconds = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(1)} s`);
const percent = (ratio: number | null) => (ratio === null ? '—' : `${Math.round(ratio * 100)} %`);
const number = (value: number) => value.toLocaleString('fr-FR');
const day = (value: string | null) => (value ? new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');

export function StatsView({ onBack }: { onBack: () => void }) {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminStats().then(setStats).catch((e: Error) => setError(e.message));
  }, []);

  const totalCost = stats?.models.reduce((sum, m) => sum + m.cost.mid, 0) ?? 0;

  return (
    <div className="stats">
      <header className="stats-head">
        <div>
          <h1>Statistiques</h1>
          <p className="subtitle">Coûts et durées de génération, par modèle.</p>
        </div>
        <button type="button" onClick={onBack}>
          Retour à Wake
        </button>
      </header>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {!stats && !error && <p className="stats-note">Chargement…</p>}
      {stats && <AccountCard account={stats.account} />}
      {stats && stats.totalRuns === 0 && <p className="stats-note">Aucune génération enregistrée pour l’instant.</p>}

      {stats && stats.totalRuns > 0 && (
        <>
          <p className="stats-note">
            {number(stats.totalRuns)} génération(s), {money(totalCost)} de coût estimé au total. Les coûts sont calculés
            à partir des tokens réellement consommés et des tarifs publics, avec une marge de ±{Math.round(stats.spread * 100)} %.
          </p>
          {stats.models.map((model) => (
            <ModelCard key={model.id} model={model} />
          ))}
        </>
      )}
    </div>
  );
}

function AccountCard({ account }: { account: AdminStats['account'] }) {
  const quotas: AccountQuota[] = account.quotas ?? [];
  return (
    <section className="stats-model" aria-labelledby="stats-compte">
      <h2 id="stats-compte">Compte Copilot</h2>
      <p className="stats-note">Compte dont le jeton sert à Wake (WAKE_GITHUB_TOKEN). Quotas lus à l’instant.</p>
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

function ModelCard({ model }: { model: ModelStat }) {
  const indicateurs: [string, string][] = [
    ['Générations', number(model.runs)],
    ['Réussite', percent(model.successRate)],
    ['Échecs', number(model.failed)],
    ['Coût moyen / génération', money(model.costPerRun)],
    ['Durée moyenne', seconds(model.averageDurationMs)],
    ['Appels API', number(model.apiCalls)],
    ['Durée moyenne d’un appel', seconds(model.averageApiMs)],
    ['Tokens entrée / sortie', `${number(model.inputTokens)} / ${number(model.outputTokens)}`],
  ];

  return (
    <section className="stats-model" aria-labelledby={`stats-${model.id}`}>
      <h2 id={`stats-${model.id}`}>{model.name}</h2>
      <div className="stats-cost">
        <span>Coût total estimé</span>
        <strong>{money(model.cost.mid)}</strong>
        <span>
          fourchette {money(model.cost.low)} – {money(model.cost.high)}
        </span>
      </div>

      <dl className="stats-kpis">
        {indicateurs.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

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

