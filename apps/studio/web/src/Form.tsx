import { useRef, useState, type FormEvent } from 'react';

type Shot = { id: number; file: File; caption: string; url: string };
type LogoMode = 'ai' | 'upload' | 'none';
type RepoImport = { fields: Record<string, string>; context: string; repo: { source: string; isPublic: boolean; hasReadme: boolean } };
type Analysis = { useCase: string; audience: string; features: string; markdown: string };

const examples = [
  {
    label: 'Google Stitch',
    image: '/examples/stitch.svg',
    filename: 'google-stitch-ratemyspec.png',
    caption: 'Aperçu illustratif de RateMySpec dans Stitch',
    duration: 30,
    fields: {
      title: 'Google Stitch — concevoir des interfaces avec l’IA',
      description: 'Google Stitch transforme une description en interfaces web ou mobiles. On peut explorer plusieurs propositions, affiner les écrans sur un canevas et exporter le résultat.',
      useCase: 'Un designer décrit un outil de revue de spécifications. Stitch génère plusieurs écrans, qu’il compare puis affine avec des instructions en langage naturel. Il sélectionne la maquette RateMySpec, vérifie son parcours et exporte le résultat pour poursuivre le développement.',
      audience: 'Designers produit, développeurs et équipes qui prototypent rapidement une interface.',
      features: 'Génération d’écrans depuis un prompt, variantes de conception, édition conversationnelle, canevas multi-écrans et export vers les outils de conception et de développement.',
      team: 'Google Labs',
      link: 'https://stitch.withgoogle.com/',
    },
  },
  {
    label: 'Google.com',
    image: '/examples/google.svg',
    filename: 'google-homepage.png',
    caption: 'Aperçu illustratif de la page Google Search',
    duration: 30,
    fields: {
      title: 'Google Search — trouver une information sur le web',
      description: 'Google Search aide chacun à trouver rapidement des pages, des images et des réponses pertinentes à partir d’une requête.',
      useCase: 'Une personne saisit une question dans la barre de recherche. Elle parcourt les résultats, ouvre une source utile puis précise sa requête ou passe à la recherche d’images pour approfondir.',
      audience: 'Grand public, étudiants, professionnels et toute personne qui recherche une information en ligne.',
      features: 'Recherche web, suggestions de requêtes, résultats classés, recherche d’images et accès aux services Google.',
      team: 'Google Search',
      link: 'https://www.google.com/',
    },
  },
  {
    label: 'Magellan',
    image: '/examples/magellan.svg',
    filename: 'magellan-homepage.png',
    caption: 'Aperçu illustratif de l’accueil Magellan',
    duration: 35,
    fields: {
      title: 'Magellan — conseil en management et technologies',
      description: 'Magellan accompagne les entreprises et les acteurs publics dans leurs transformations stratégiques, métiers et technologiques, du conseil au déploiement.',
      useCase: 'Un décideur prépare une transformation. Il découvre les expertises de conseil et de technologie, explore les domaines adaptés à son enjeu, consulte des références et des insights, puis contacte Magellan pour cadrer son projet.',
      audience: 'Directions générales, DSI, directions métiers et organisations publiques en transformation.',
      features: 'Conseil et technologies, Data et IA, cybersécurité, stratégie IT, expérience client, cloud et infrastructure, expertises sectorielles et prise de contact.',
      team: 'Magellan',
      link: 'https://www.magellangroup.eu/fr/',
    },
  },
] as const;

const tonePresets = [
  {
    label: 'Pro / Corporate',
    preview: 'corporate',
    value: 'clean Enterprise SaaS product launch, sleek minimalist design, corporate polish, trusted B2B software presentation, calm and authoritative narration',
  },
  {
    label: 'Enfantin / Ludique',
    preview: 'playful',
    value: "playful and whimsical children's app launch, bright cheerful colors, friendly bouncy animations, fun, lighthearted and joyful storytelling",
  },
  {
    label: 'Rapide & visuel (High-Energy)',
    preview: 'high-energy',
    value: 'high-energy fast-paced tech demo, rapid-fire feature reveals, dynamic kinetic typography, punchy modern motion design, relentless momentum',
  },
  {
    label: 'Startup Hype (Rétro 2016)',
    preview: 'startup-2016',
    value: 'fake Series A launch from 2016, over-the-top startup hype, ambitious growth metrics and disruptive vision',
  },
  {
    label: 'Cyberpunk / Underground',
    preview: 'cyberpunk',
    value: 'dark cyberpunk terminal aesthetic, neon accent glows, raw developer hacker tool showcase, intense synthwave vibe',
  },
] as const;

let nextId = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function loadExampleImage(src: string, filename: string): Promise<File> {
  const response = await fetch(src);
  if (!response.ok) throw new Error('Image de l’exemple indisponible.');
  const sourceUrl = URL.createObjectURL(await response.blob());
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Image de l’exemple illisible.'));
      image.src = sourceUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Impossible de préparer l’image de l’exemple.');
    context.drawImage(image, 0, 0);
    const png = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Impossible de préparer l’image de l’exemple.')), 'image/png'),
    );
    return new File([png], filename, { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

export default function Form({ onStarted }: { onStarted: (id: string) => void }) {
  const formRef = useRef<HTMLFormElement>(null);
  const imported = useRef<Record<string, string>>({});
  const [shots, setShots] = useState<Shot[]>([]);
  const [logoMode, setLogoMode] = useState<LogoMode>('ai');
  const [duration, setDuration] = useState(20);
  const [toneChoice, setToneChoice] = useState('');
  const [customTone, setCustomTone] = useState('');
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
  const [loadingExample, setLoadingExample] = useState('');
  const [exampleError, setExampleError] = useState('');
  const ready = mode === 'manual' || repoDone;
  const selectedTone = tonePresets.find(({ value }) => value === toneChoice);

  // N'écrase que les champs vides ou encore tels qu'importés : une saisie de l'utilisateur est conservée.
  function fill(fields: Record<string, string>, replace = false) {
    for (const [name, value] of Object.entries(fields)) {
      const el = formRef.current?.elements.namedItem(name);
      if (!value || !(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) continue;
      if (!replace && el.value && el.value !== imported.current[name]) continue;
      el.value = imported.current[name] = value;
    }
  }

  async function applyExample(example: (typeof examples)[number]) {
    setLoadingExample(example.label);
    setExampleError('');
    try {
      const file = await loadExampleImage(example.image, example.filename);
      fill(example.fields, true);
      shots.forEach((shot) => URL.revokeObjectURL(shot.url));
      setShots([{ id: nextId++, file, caption: example.caption, url: URL.createObjectURL(file) }]);
      setLogoMode('ai');
      setDuration(example.duration);
    } catch (err) {
      setExampleError((err as Error).message);
    } finally {
      setLoadingExample('');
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
    data.set('tone', toneChoice === 'custom' ? customTone : toneChoice);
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

      <section className="example-presets" hidden={mode !== 'manual'} aria-label="Exemples préremplis">
        <p className="note">Choisir un exemple remplace les champs et les captures déjà saisis.</p>
        <div className="preset-list">
          {examples.map((example) => (
            <button key={example.label} type="button" className="preset" disabled={!!loadingExample} onClick={() => applyExample(example)}>
              {loadingExample === example.label ? 'Chargement…' : example.label}
            </button>
          ))}
        </div>
        {exampleError && <p className="error" role="alert">{exampleError}</p>}
      </section>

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
          Ton de l’animation
          <select value={toneChoice} onChange={(e) => setToneChoice(e.target.value)}>
            <option value="">Aucun ton imposé</option>
            {tonePresets.map(({ label, value }) => <option key={value} value={value}>{label}</option>)}
            <option value="custom">Personnalisé</option>
          </select>
        </label>
        {mode === 'manual' && selectedTone && (
          <figure className="tone-preview">
            <video
              key={selectedTone.preview}
              src={`/tone-previews/${selectedTone.preview}.mp4`}
              autoPlay
              loop
              muted
              playsInline
              controls
              preload="none"
              aria-label={`Aperçu vidéo du ton ${selectedTone.label}`}
            />
            <figcaption>{selectedTone.label}</figcaption>
          </figure>
        )}
        {toneChoice === 'custom' && (
          <label>
            Ton personnalisé
            <textarea rows={2} maxLength={500} value={customTone} onChange={(e) => setCustomTone(e.target.value)} placeholder="Décrivez le style, le rythme ou l’ambiance souhaités" />
          </label>
        )}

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
