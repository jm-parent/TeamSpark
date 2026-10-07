import { useRef, useState, type FormEvent } from 'react';

type Shot = { id: number; file: File; caption: string; url: string };
type LogoMode = 'ai' | 'upload' | 'none';
type RepoImport = { fields: Record<string, string>; context: string; repo: { source: string; isPublic: boolean; hasReadme: boolean } };
type Analysis = { useCase: string; audience: string; features: string; markdown: string };

let nextId = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function Form({ onStarted }: { onStarted: (id: string) => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const imported = useRef<Record<string, string>>({});
  const [shots, setShots] = useState<Shot[]>([]);
  const [logoMode, setLogoMode] = useState<LogoMode>('ai');
  const [duration, setDuration] = useState(20);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [repoUrl, setRepoUrl] = useState('');
  const [repoToken, setRepoToken] = useState('');
  const [repoContext, setRepoContext] = useState('');
  const [repoNote, setRepoNote] = useState('');
  const [repoError, setRepoError] = useState('');
  const [importing, setImporting] = useState(false);
  const [wantAnalysis, setWantAnalysis] = useState(true);
  const [analyzing, setAnalyzing] = useState('');
  const [analysisText, setAnalysisText] = useState('');
  const [mode, setMode] = useState<'repo' | 'manual'>('repo');
  const [repoDone, setRepoDone] = useState(false);
  const ready = mode === 'manual' || repoDone;

  // N'écrase que les champs vides ou encore tels qu'importés : une saisie de l'utilisateur est conservée.
  function fill(fields: Record<string, string>) {
    for (const [name, value] of Object.entries(fields)) {
      const el = formRef.current?.elements.namedItem(name);
      if (!value || !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) continue;
      if (el.value && el.value !== imported.current[name]) continue;
      el.value = imported.current[name] = value;
    }
  }

  async function analyzeCode(baseContext: string) {
    setAnalyzing('Démarrage…');
    try {
      const start = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: repoUrl, token: repoToken }),
      });
      const { id, error: err } = await start.json();
      if (!start.ok) throw new Error(err ?? 'Analyse impossible.');
      for (;;) {
        await sleep(3000);
        const r = await fetch(`/api/jobs/${id}`);
        const j = await r.json();
        if (!r.ok || j.status === 'error') throw new Error(j.error ?? 'Analyse impossible.');
        if (j.status === 'done') {
          const a = j.analysis as Analysis;
          fill({ useCase: a.useCase, audience: a.audience, features: a.features });
          setRepoContext(a.markdown + '\n\n' + baseContext);
          setAnalysisText(a.markdown);
          return;
        }
        setAnalyzing(j.log?.at(-1) ?? 'Analyse en cours…');
      }
    } catch (err) {
      setRepoError(`Analyse du code : ${(err as Error).message}`);
    } finally {
      setAnalyzing('');
      setRepoToken('');
    }
  }

  async function importRepo() {
    setRepoError('');
    setRepoNote('');
    setAnalysisText('');
    setImporting(true);
    try {
      const r = await fetch('/api/repo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: repoUrl, token: repoToken }),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? 'Échec de l’import.');
      const { fields, context, repo } = body as RepoImport;
      fill(fields);
      setRepoContext(context);
      setRepoDone(true);
      setRepoNote(
        `Dépôt ${repo.source} ${repo.isPublic ? 'public' : 'privé'} importé${repo.hasReadme ? '' : ' (sans README)'}. Relisez et complétez les champs, puis ajoutez des captures d'écran.`,
      );
      setImporting(false);
      if (wantAnalysis) await analyzeCode(context);
      else setRepoToken('');
    } catch (err) {
      setRepoError((err as Error).message);
    } finally {
      setImporting(false);
    }
  }

  const addShots = (files: File[]) => {
    if (!files.length) return;
    const added = files.map((file) => ({ id: nextId++, file, caption: '', url: URL.createObjectURL(file) }));
    setShots((s) =>
      [...s, ...added].slice(0, 8),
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
    data.delete('repoUrl'); // le jeton et l'URL ne servent qu'à l'import ; seul le contexte est envoyé
    data.delete('repoToken');
    data.set('repoContext', mode === 'repo' ? repoContext : '');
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
    <form className="ts-form" onSubmit={submit} ref={formRef}>
      <div>
        <h1>Votre initiative</h1>
        <p className="lead">
          Plus vous donnez d'informations, meilleure sera la génération. Seuls le <strong>titre</strong>, la <strong>description</strong> et le <strong>cas d'usage</strong> sont obligatoires.
        </p>
      </div>

      <div className="choices two" role="radiogroup" aria-label="Mode de saisie">
        {([['repo', 'Depuis un dépôt', 'URL GitHub ou Azure DevOps'], ['manual', 'À la main', 'Je remplis moi-même']] as const).map(([v, label, sub]) => (
          <label key={v} className="choice">
            <input type="radio" name="mode" value={v} checked={mode === v} onChange={() => setMode(v)} />
            {label}
            <small>{sub}</small>
          </label>
        ))}
      </div>

      <section className="panel" hidden={mode !== 'repo'}>
        <h2>Importer depuis un dépôt</h2>
        <div className="cols">
          <label>
            URL du dépôt GitHub ou Azure DevOps
            <input name="repoUrl" type="url" value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), repoUrl.trim() && importRepo())} placeholder="https://github.com/org/dépôt" />
          </label>
          <label>
            <span>Jeton d'accès (PAT) <small>(dépôt privé)</small></span>
            <input name="repoToken" type="password" autoComplete="off" value={repoToken} onChange={(e) => setRepoToken(e.target.value)} placeholder="Lecture seule suffit" />
          </label>
        </div>
        <p className="note">Le jeton n'est utilisé que pour lire le dépôt : il n'est ni conservé ni transmis à l'agent. Le README (et l'analyse du code) servent de contexte à la génération.</p>
        <label className="check">
          <input type="checkbox" checked={wantAnalysis} onChange={(e) => setWantAnalysis(e.target.checked)} /> Analyser le code avec l'IA (cas d'usage, navigation, écrans ; quelques minutes, consomme votre quota Copilot)
        </label>
        <button type="button" className="btn ghost" disabled={importing || !!analyzing || !repoUrl.trim()} onClick={importRepo}>{importing ? 'Import…' : 'Importer'}</button>
        {analyzing && <p className="hint" role="status">Analyse du code en cours : {analyzing}</p>}
        {repoNote && <p className="hint" role="status">{repoNote}</p>}
        {repoError && <p className="error" role="alert">{repoError}</p>}
        {analysisText && (
          <details>
            <summary>Analyse du code transmise à la génération</summary>
            <pre>{analysisText}</pre>
          </details>
        )}
      </section>

      <div className="fields" hidden={!ready}>
      <fieldset className="sec">
        <legend>
          Informations essentielles <span className="tag">Requis</span>
        </legend>
        <label>
          Titre *
          <input name="title" required maxLength={80} placeholder="Ex: Refonte du portail client et agent conversationnel unifié" />
        </label>
        <label>
          Description *
          <textarea name="description" required rows={3} maxLength={2000} placeholder="Que fait l'initiative, en quelques phrases ?" />
        </label>
        <label>
          Cas d'usage normal *
          <textarea name="useCase" required rows={5} maxLength={4000} placeholder="Qui l'utilise, dans quel contexte, étape par étape, jusqu'au résultat." />
        </label>
      </fieldset>

      <fieldset className="sec">
        <legend>Cible &amp; fonctionnalités</legend>
        <div className="cols">
          <label>
            Public visé
            <input name="audience" maxLength={1000} placeholder="Ex: Équipes produit, développeurs, clients finaux" />
          </label>
          <label>
            Fonctionnalités clés
            <textarea name="features" rows={3} maxLength={3000} placeholder="Ex: Génération IA, export vidéo, scoring automatique" />
          </label>
        </div>
      </fieldset>

      <fieldset className="sec">
        <legend>Équipe &amp; diffusion</legend>
        <div className="cols">
          <label>
            <span>Équipe <small>(séparée par des virgules, 5 max)</small></span>
            <input name="team" placeholder="Prénom Nom, Prénom Nom" />
          </label>
          <label>
            <span>Lien public <small>(produit ou dépôt)</small></span>
            <input name="link" type="url" placeholder="https://…" />
          </label>
        </div>
      </fieldset>

      <fieldset className="sec">
        <legend>Médias &amp; paramètres vidéo</legend>
        <label className="drop">
          <b>Glissez vos captures ici, ou <u>parcourez vos fichiers</u></b>
          <span>8 max, dans l'ordre du parcours · PNG, JPG, WebP</span>
          <input
            type="file"
            name="screens"
            accept="image/png,image/jpeg,image/webp"
            multiple
            onChange={(e) => {
              addShots(Array.from(e.currentTarget.files ?? []));
              e.currentTarget.value = '';
            }}
          />
        </label>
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

        <div className="choices" role="radiogroup" aria-label="Logo">
          {([['ai', 'Généré par l’IA', 'Recommandé'], ['upload', 'Mon logo', 'Import direct'], ['none', 'Sans logo', 'Neutre']] as const).map(([v, label, sub]) => (
            <label key={v} className="choice">
              <input type="radio" name="logoMode" value={v} checked={logoMode === v} onChange={() => setLogoMode(v)} />
              {label}
              <small>{sub}</small>
            </label>
          ))}
        </div>
        {logoMode === 'upload' && <input type="file" name="logo" accept="image/png,image/jpeg,image/webp,image/svg+xml" required />}

        <label>
          Durée de la vidéo : {duration} s
          <input name="duration" type="range" min={20} max={120} step={5} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
        </label>
      </fieldset>

      <div className="submit">
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn" disabled={busy || !!analyzing}>{busy ? 'Envoi…' : analyzing ? 'Analyse en cours…' : 'Lancer la génération'}</button>
        <p>Génération motorisée par votre accès GitHub Copilot</p>
      </div>
      </div>
    </form>
  );
}
