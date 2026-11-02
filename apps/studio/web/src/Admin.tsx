import { useEffect, useState } from 'react';
import { Button } from '@sparks/ui/Button';
import { Input } from '@sparks/ui/Input';

const call = async (url: string, init?: RequestInit): Promise<string[]> => {
  const r = await fetch(url, init);
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error ?? 'Erreur inattendue.');
  return body.logins;
};

// Comptes GitHub autorisés à utiliser le modèle de l'équipe (Foundry) ; réservé aux administrateurs.
export default function Admin({ onBack }: { onBack: () => void }) {
  const [logins, setLogins] = useState<string[]>();
  const [login, setLogin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<string[]>) => {
    setBusy(true);
    setError('');
    try {
      setLogins(await action());
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => void run(() => call('/api/admin/foundry-users')), []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => call('/api/admin/foundry-users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login }) }));
    if (ok) setLogin('');
  };

  return (
    <section className="card">
      <h2>Accès au modèle de l'équipe (Foundry)</h2>
      <p className="note">Seuls ces comptes GitHub (et les administrateurs) voient l'option « Utiliser le modèle de l'équipe (Foundry) » dans leurs Paramètres. Les générations en cours ne sont pas interrompues.</p>
      <form onSubmit={add}>
        <label>
          Login GitHub
          <Input value={login} onChange={(e) => setLogin(e.target.value)} placeholder="prenom-nom_entreprise" autoComplete="off" />
        </label>
        <Button type="submit" disabled={busy || !login.trim()}>Autoriser</Button>
      </form>
      {error && <p className="note" role="alert">{error}</p>}
      {logins && !logins.length && <p className="note">Aucun compte autorisé.</p>}
      <ul>
        {logins?.map((l) => (
          <li key={l}>
            {l}{' '}
            <button type="button" className="link" disabled={busy} onClick={() => run(() => call(`/api/admin/foundry-users/${encodeURIComponent(l)}`, { method: 'DELETE' }))}>
              Retirer
            </button>
          </li>
        ))}
      </ul>
      <Button type="button" appearance="ghost" onClick={onBack}>Retour</Button>
    </section>
  );
}
