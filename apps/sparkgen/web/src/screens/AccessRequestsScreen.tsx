import { useEffect, useState } from 'react';
import { errorMessage, listBetaRequests, setWhitelisted, type BetaRequest } from '../api.ts';

type Props = { onBack: () => void };

// Demandes d'invitation à la bêta, les plus récentes d'abord, avec ajout ou retrait de la liste blanche.
export function AccessRequestsScreen({ onBack }: Props) {
  const [requests, setRequests] = useState<BetaRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    listBetaRequests()
      .then((r) => setRequests(r.requests))
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const toggle = (r: BetaRequest) => {
    if (r.approved && !window.confirm(`Retirer ${r.login} de la liste blanche ?`)) return;
    setBusy(r.account);
    setError(null);
    setWhitelisted(r.account, !r.approved)
      .then(({ request: updated }) =>
        setRequests((rs) => rs && rs.map((x) => (x.account === updated.account ? updated : x))),
      )
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setBusy(null));
  };

  return (
    <section className="panel dash">
      <div className="actions">
        <h2>Demandes d'accès à la bêta</h2>
        <span className="spacer" />
        <button type="button" className="secondary" onClick={onBack}>
          ← Retour au script
        </button>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {!requests && !error && <p className="muted">Chargement…</p>}
      {requests && requests.length === 0 && <p className="muted">Aucune demande pour le moment.</p>}
      {requests && requests.length > 0 && (
        <table className="access-table">
          <thead>
            <tr>
              <th>Demandée le</th>
              <th>Compte</th>
              <th>Nom</th>
              <th>Message</th>
              <th>Statut</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {requests.map((r) => (
              <tr key={r.account}>
                <td>
                  <time dateTime={r.requestedAt}>
                    {new Date(r.requestedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                  </time>
                </td>
                <td>{r.login}</td>
                <td>{r.name ?? '–'}</td>
                <td className="access-message">{r.message || '–'}</td>
                <td>
                  {r.approved ? (
                    <span className="badge badge-ok">Liste blanche</span>
                  ) : (
                    <span className="badge">En attente</span>
                  )}
                </td>
                <td>
                  <button
                    type="button"
                    className={r.approved ? 'secondary danger' : undefined}
                    disabled={busy === r.account}
                    onClick={() => toggle(r)}
                  >
                    {r.approved ? 'Retirer' : 'Ajouter à la liste blanche'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
