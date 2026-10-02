import { useState, type FormEvent } from 'react';

type Shot = { id: number; file: File; caption: string; url: string };
type LogoMode = 'ai' | 'upload' | 'none';

let nextId = 0;

export default function Form({ onStarted }: { onStarted: (id: string) => void }) {
  const [shots, setShots] = useState<Shot[]>([]);
  const [logoMode, setLogoMode] = useState<LogoMode>('ai');
  const [duration, setDuration] = useState(20);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const addShots = (files: FileList | null) => {
    if (!files) return;
    setShots((s) =>
      [...s, ...Array.from(files).map((file) => ({ id: nextId++, file, caption: '', url: URL.createObjectURL(file) }))].slice(0, 8),
    );
  };
  const move = (i: number, d: -1 | 1) =>
    setShots((s) => {
      const a = [...s];
      [a[i], a[i + d]] = [a[i + d], a[i]];
      return a;
    });

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError('');
    const data = new FormData(e.currentTarget);
    data.delete('screens');
    for (const s of shots) {
      data.append('screens', s.file);
      data.append('captions', s.caption);
    }
    if (logoMode !== 'upload') data.delete('logo');
    setBusy(true);
    try {
      const r = await fetch('/api/jobs', { method: 'POST', body: data });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? 'Échec de l’envoi.');
      onStarted(body.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Votre initiative</h2>
      <p className="hint">Plus vous donnez d'informations, meilleure sera la génération. Seuls le titre, la description et le cas d'usage sont obligatoires.</p>

      <label>
        Titre *
        <input name="title" required maxLength={80} />
      </label>
      <label>
        Description *
        <textarea name="description" required rows={3} maxLength={2000} placeholder="Que fait l'initiative, en quelques phrases ?" />
      </label>
      <label>
        Cas d'usage normal *
        <textarea name="useCase" required rows={5} maxLength={4000} placeholder="Qui l'utilise, dans quel contexte, étape par étape, jusqu'au résultat." />
      </label>
      <label>
        Public visé
        <input name="audience" maxLength={1000} />
      </label>
      <label>
        Fonctionnalités clés
        <textarea name="features" rows={3} maxLength={3000} />
      </label>

      <div className="row">
        <label>
          Équipe (séparée par des virgules, 5 max)
          <input name="team" placeholder="Prénom Nom, Prénom Nom" />
        </label>
        <label>
          Lien public (produit ou dépôt)
          <input name="link" type="url" placeholder="https://…" />
        </label>
      </div>

      <fieldset>
        <legend>Captures d'écran (8 max, dans l'ordre du parcours)</legend>
        <input type="file" name="screens" accept="image/png,image/jpeg,image/webp" multiple onChange={(e) => (addShots(e.target.files), (e.target.value = ''))} />
        <ol className="shots">
          {shots.map((s, i) => (
            <li key={s.id}>
              <img src={s.url} alt="" />
              <input value={s.caption} placeholder="Légende (optionnelle)" maxLength={200} onChange={(e) => setShots((a) => a.map((x) => (x.id === s.id ? { ...x, caption: e.target.value } : x)))} />
              <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Monter">↑</button>
              <button type="button" disabled={i === shots.length - 1} onClick={() => move(i, 1)} aria-label="Descendre">↓</button>
              <button type="button" onClick={() => setShots((a) => a.filter((x) => x.id !== s.id))} aria-label="Retirer">✕</button>
            </li>
          ))}
        </ol>
      </fieldset>

      <fieldset>
        <legend>Logo</legend>
        <div className="choices">
          {([['ai', 'Généré par l’IA'], ['upload', 'Mon logo'], ['none', 'Sans logo']] as const).map(([v, label]) => (
            <label key={v} className="inline">
              <input type="radio" name="logoMode" value={v} checked={logoMode === v} onChange={() => setLogoMode(v)} /> {label}
            </label>
          ))}
        </div>
        {logoMode === 'upload' && <input type="file" name="logo" accept="image/png,image/jpeg,image/webp,image/svg+xml" required />}
      </fieldset>

      <label>
        Durée de la vidéo : {duration} s
        <input name="duration" type="range" min={20} max={120} step={5} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
      </label>

      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? 'Envoi…' : 'Lancer la génération'}</button>
    </form>
  );
}
