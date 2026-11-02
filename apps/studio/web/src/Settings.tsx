import { useState } from 'react';
import { Button } from '@sparks/ui/Button';
import useModal from './useModal';

// Réservé aux comptes autorisés (liste d'admin) : le choix s'applique à toutes les utilisations de l'IA de Studio.
export default function Settings({ engine, open, onClose }: { engine: 'copilot' | 'foundry'; open: boolean; onClose: () => void }) {
  const modal = useModal(open, onClose);
  const [error, setError] = useState('');

  const toggle = async (on: boolean) => {
    setError('');
    const r = await fetch('/api/engine', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ engine: on ? 'foundry' : 'copilot' }) });
    if (r.ok) location.reload();
    else setError((await r.json().catch(() => ({}))).error ?? 'Changement impossible.');
  };

  return (
    <dialog {...modal} className="sparky-dialog" aria-labelledby="settings-title">
      <h2 id="settings-title">Moteur d’IA</h2>
      <label className="check">
        <input type="checkbox" checked={engine === 'foundry'} onChange={(e) => toggle(e.target.checked)} /> Utiliser le modèle de l'équipe (Foundry) plutôt que mon GitHub Copilot
      </label>
      <p className="note">S'applique à toutes les utilisations de l'IA : analyse, génération vidéo, reformulation et conseils de Sparky. La page se recharge.</p>
      {error && <p className="note" role="alert">{error}</p>}
      <div className="sparky-dialog-actions">
        <Button type="button" onClick={onClose}>Fermer</Button>
      </div>
    </dialog>
  );
}
