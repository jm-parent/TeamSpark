import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@sparks/ui/Button';
import { Textarea } from '@sparks/ui/Textarea';
import useModal from './useModal';
import { getSparkyContext, getSparkySnap, sparkyReact, sparkySay } from './sparkyStore';

const TYPES = [
  { id: 'bug', label: 'Un problème' },
  { id: 'idee', label: 'Une idée' },
  { id: 'autre', label: 'Autre' },
];
const MAX = 2000;

// Où en est l'utilisateur : jamais le contenu du formulaire.
function captureContext() {
  const bubble = getSparkySnap().bubble;
  const alert = document.querySelector('[role="alert"]')?.textContent ?? '';
  return {
    page: location.hash || '#/',
    step: getSparkyContext().step,
    version: __APP_VERSION__,
    jobId: location.hash.match(/^#\/job\/([\w-]+)$/)?.[1] ?? '',
    lastError: (bubble?.kind === 'error' ? bubble.text : alert).trim(),
    userAgent: navigator.userAgent,
  };
}

export default function Feedback({ open, onClose }: { open: boolean; onClose: () => void }) {
  const modal = useModal(open, onClose);
  const [type, setType] = useState('bug');
  const [text, setText] = useState('');
  const [context, setContext] = useState(captureContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setContext(captureContext());
    setError('');
  }, [open]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return setError('Décrivez le problème en quelques mots.');
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type, text, context }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Envoi impossible, réessayez.');
      setText('');
      onClose();
      sparkySay('Merci, votre message est transmis !', 'hint');
      sparkyReact('success');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog {...modal} className="sparky-dialog feedback-dialog" aria-labelledby="feedback-title">
      <form onSubmit={send}>
        <h2 id="feedback-title">Signaler un problème</h2>
        <fieldset className="feedback-types">
          <legend>Votre message concerne…</legend>
          {TYPES.map((t) => (
            <label key={t.id} className="check">
              <input type="radio" name="feedback-type" checked={type === t.id} onChange={() => setType(t.id)} /> {t.label}
            </label>
          ))}
        </fieldset>
        <label className="feedback-text">
          Que s’est-il passé ?
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={MAX} placeholder="Ce que vous faisiez, ce que vous attendiez, ce qui s’est passé…" autoFocus />
        </label>
        <p className="note">
          Joint automatiquement : votre identifiant GitHub, la page et l’étape en cours, la version{context.jobId ? ', la génération' : ''}{context.lastError ? ' et le dernier message d’erreur' : ''}. Jamais le contenu de votre formulaire.
        </p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="sparky-dialog-actions">
          <Button type="button" appearance="ghost" onClick={onClose}>Annuler</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Envoi…' : 'Envoyer'}</Button>
        </div>
      </form>
    </dialog>
  );
}
