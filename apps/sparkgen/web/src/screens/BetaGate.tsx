import { useState } from 'react';
import { BETA_MESSAGE_MAX, errorMessage, requestBeta, type BetaRequest } from '../api.ts';

type Props = {
  request: BetaRequest | null;
  onSent: (request: BetaRequest) => void;
  onBack: () => void;
};

// Popup bloquante pour les comptes non autorisés : demande d'invitation, puis date d'envoi tant que la demande existe.
export function BetaGate({ request, onSent, onBack }: Props) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = () => {
    setBusy(true);
    setError(null);
    requestBeta(message.trim())
      .then((r) => onSent(r.request))
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setBusy(false));
  };

  return (
    <div className="modal-backdrop blurred" role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="beta-title">
        <h3 id="beta-title">StoryBoard est en bêta fermée</h3>
        <p>L'application n'est pas encore ouverte à tous. Son accès est réservé aux testeurs invités.</p>

        {request && (
          <p className="muted">
            Demande envoyée le {new Date(request.requestedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}. Nous
            reviendrons vers vous.
          </p>
        )}
        {!request && (
          <label className="beta-field">
            <span className="muted small">Pourquoi souhaitez-vous tester StoryBoard ? (facultatif)</span>
            <textarea
              rows={3}
              maxLength={BETA_MESSAGE_MAX}
              value={message}
              disabled={busy}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
        )}

        {error && <p className="alert" role="alert">{error}</p>}
        <div className="modal-actions">
          {!request && (
            <button type="button" onClick={send} disabled={busy}>
              Demander une invitation
            </button>
          )}
          <button type="button" className="secondary" onClick={onBack}>
            Retour à l'accueil
          </button>
        </div>
      </div>
    </div>
  );
}
