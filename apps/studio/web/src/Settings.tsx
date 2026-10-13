import { useRef, useState } from 'react';

// Réservé aux comptes autorisés (liste d'admin) : le choix s'applique à toutes les utilisations de l'IA de Studio.
export default function Settings({ engine }: { engine: 'copilot' | 'foundry' }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState('');

  const toggle = async (on: boolean) => {
    setError('');
    const r = await fetch('/api/engine', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ engine: on ? 'foundry' : 'copilot' }) });
    if (r.ok) location.reload();
    else setError((await r.json().catch(() => ({}))).error ?? 'Changement impossible.');
  };

  return (
    <>
      <button type="button" className="link" onClick={() => dialog.current?.showModal()}>Paramètres</button>
      <dialog ref={dialog} className="sparky-dialog" aria-labelledby="settings-title" onClick={(e) => e.target === dialog.current && dialog.current.close()}>
        <h2 id="settings-title">Paramètres</h2>
        <label className="check">
          <input type="checkbox" checked={engine === 'foundry'} onChange={(e) => toggle(e.target.checked)} /> Utiliser le modèle de l'équipe (Foundry) plutôt que mon GitHub Copilot
        </label>
        <p className="note">S'applique à toutes les utilisations de l'IA : analyse, génération vidéo, reformulation et conseils de Sparky. La page se recharge.</p>
        {error && <p className="note" role="alert">{error}</p>}
        <div className="sparky-dialog-actions">
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>Fermer</button>
        </div>
      </dialog>
    </>
  );
}
