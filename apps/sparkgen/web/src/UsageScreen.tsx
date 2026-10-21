import { Fragment, useEffect, useState } from 'react';
import { adminCsvUrl, errorMessage, getAdminStats, getUsage, type AdminStats, type Totals, type Usage } from './api.ts';

type Props = { onBack: () => void };

const KIND_LABEL = { improve: 'Amélioration du script', storyboard: 'Storyboard', maquette: 'Maquette' } as const;
const STATUS_LABEL = { done: 'Terminé', error: 'Échec', cancelled: 'Annulé' } as const;
// Clés produites par le serveur : improve, plan, scene (une par scène, scene-N regroupé), ask (repli).
const STEP_LABEL = (step: string) =>
  ({ improve: 'Amélioration', plan: 'Plan', scene: 'Mockups de scène', ask: 'Autre' })[step] ?? step;

const nombre = (n: number) => n.toLocaleString('fr-FR');
const aiu = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

function TotalsLine({ totals }: { totals: Totals }) {
  return (
    <p>
      <strong>{nombre(totals.generations)}</strong> génération(s) · <strong>{nombre(totals.calls)}</strong> appel(s) IA ·{' '}
      <strong>{nombre(totals.inputTokens + totals.outputTokens)}</strong> jetons ({nombre(totals.inputTokens)} entrée /{' '}
      {nombre(totals.outputTokens)} sortie) · <strong>{aiu(totals.aiu)}</strong> AIU
    </p>
  );
}

export function UsageScreen({ onBack }: Props) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getUsage()
      .then((u) => {
        setUsage(u);
        if (u.admin) return getAdminStats().then(setStats);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  return (
    <section className="panel usage">
      <div className="actions">
        <h2>Mes générations</h2>
        <span className="spacer" />
        <button type="button" className="secondary" onClick={onBack}>
          ← Retour au script
        </button>
      </div>
      <p className="muted small">
        Consommation IA des générations StoryBoard, en AIU (unité de consommation GitHub Copilot). Les montants sont ceux
        de l’usage réel remonté par le SDK.
      </p>

      {error && <p className="alert" role="alert">{error}</p>}
      {!usage && !error && <p className="muted">Chargement…</p>}

      {usage && (
        <>
          <TotalsLine totals={usage.totals} />

          {usage.records.length === 0 ? (
            <p className="muted">Aucune génération pour le moment.</p>
          ) : (
            <table className="usage-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Étape</th>
                  <th>Statut</th>
                  <th className="num">Scènes</th>
                  <th className="num">Appels</th>
                  <th className="num">Jetons</th>
                  <th className="num">AIU</th>
                </tr>
              </thead>
              <tbody>
                {usage.records.map((r) => (
                  <Fragment key={r.id}>
                    <tr>
                      <td>{new Date(r.endedAt).toLocaleString('fr-FR')}</td>
                      <td>{KIND_LABEL[r.kind]}</td>
                      <td>{STATUS_LABEL[r.status]}</td>
                      <td className="num">{r.scenes || '–'}</td>
                      <td className="num">{nombre(r.calls)}</td>
                      <td className="num">{nombre(r.inputTokens + r.outputTokens)}</td>
                      <td className="num">{aiu(r.aiu)}</td>
                    </tr>
                    <tr className="usage-steps">
                      <td colSpan={7} className="muted small">
                        {Object.entries(r.byStep).map(([step, s]) => (
                          <span key={step} className="usage-step">
                            {STEP_LABEL(step)} : {nombre(s.calls)} appel(s), {nombre(s.inputTokens + s.outputTokens)} jetons,{' '}
                            {aiu(s.aiu)} AIU
                          </span>
                        ))}
                      </td>
                    </tr>
                  </Fragment>
                ))}

              </tbody>
            </table>
          )}

          {usage.admin && stats && (
            <>
              <h3>Administration · tous les comptes</h3>
              <TotalsLine totals={stats.totals} />
              <p>
                <a href={adminCsvUrl} download>
                  Télécharger le CSV
                </a>
              </p>
              {stats.byLogin.length > 0 && (
                <table className="usage-table">
                  <thead>
                    <tr>
                      <th>Compte</th>
                      <th className="num">Générations</th>
                      <th className="num">Appels</th>
                      <th className="num">Jetons</th>
                      <th className="num">AIU</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.byLogin.map((l) => (
                      <tr key={l.login}>
                        <td>{l.login}</td>
                        <td className="num">{nombre(l.generations)}</td>
                        <td className="num">{nombre(l.calls)}</td>
                        <td className="num">{nombre(l.inputTokens + l.outputTokens)}</td>
                        <td className="num">{aiu(l.aiu)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
