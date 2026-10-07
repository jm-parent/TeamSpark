import { useEffect, useState } from 'react';
import type { Draft } from './draft';
import { CostEstimate, ModelPicker, type ModelsInfo } from './ModelPicker';

type RepoImport = { fields: Record<string, string>; context: string; repo: { source: string; isPublic: boolean; hasReadme: boolean } };
type Analysis = { useCase: string; audience: string; features: string; markdown: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Props = {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  fill: (values: Record<string, string>) => void;
  info?: ModelsInfo;
  modelsFailed: boolean;
  hidden: boolean;
  onBusy: (busy: boolean) => void;
};

// Reste monté (masqué) hors de son étape : une analyse en cours survit à la navigation.
export default function RepoStep({ draft, update, fill, info, modelsFailed, hidden, onBusy }: Props) {
  const [token, setToken] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [analyzing, setAnalyzing] = useState('');

  useEffect(() => onBusy(importing || !!analyzing), [importing, analyzing, onBusy]);

  async function analyzeCode(baseContext: string) {
    setAnalyzing('Démarrage…');
    try {
      const start = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: draft.repoUrl, token, model: draft.model }),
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
          update({ repoContext: a.markdown + '\n\n' + baseContext, analysisText: a.markdown });
          return;
        }
        setAnalyzing(j.log?.at(-1) ?? 'Analyse en cours…');
      }
    } catch (err) {
      setError(`Analyse du code : ${(err as Error).message}`);
    } finally {
      setAnalyzing('');
      setToken('');
    }
  }

  async function importRepo() {
    setError('');
    setNote('');
    update({ analysisText: '' });
    setImporting(true);
    try {
      const r = await fetch('/api/repo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: draft.repoUrl, token }),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? 'Échec de l’import.');
      const { fields, context, repo } = body as RepoImport;
      fill(fields);
      update({ repoContext: context, repoDone: true });
      setNote(`Dépôt ${repo.source} ${repo.isPublic ? 'public' : 'privé'} importé${repo.hasReadme ? '' : ' (sans README)'}. Relisez et complétez les champs aux étapes suivantes.`);
      setImporting(false);
      if (draft.wantAnalysis) await analyzeCode(context);
      else setToken('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setImporting(false);
    }
  }

  return (
    <section className="panel" hidden={hidden}>
      <h2>Importer depuis un dépôt</h2>
      <div className="cols">
        <label>
          URL du dépôt GitHub ou Azure DevOps
          <input
            type="text"
            inputMode="url"
            value={draft.repoUrl}
            onChange={(e) => update({ repoUrl: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), draft.repoUrl.trim() && importRepo())}
            placeholder="https://github.com/org/dépôt"
          />
        </label>
        <label>
          <span>Jeton d'accès (PAT) <small>(dépôt privé)</small></span>
          <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Lecture seule suffit" />
        </label>
      </div>
      <p className="note">Le jeton n'est utilisé que pour lire le dépôt : il n'est ni conservé ni transmis à l'agent. Le README (et l'analyse du code) servent de contexte à la génération.</p>
      <label className="check">
        <input type="checkbox" checked={draft.wantAnalysis} onChange={(e) => update({ wantAnalysis: e.target.checked })} /> Analyser le code avec l'IA (cas d'usage, navigation, écrans ; quelques minutes, consomme votre quota Copilot)
      </label>
      {draft.wantAnalysis && (
        <>
          <ModelPicker info={info} failed={modelsFailed} value={draft.model} onChange={(model) => update({ model })} />
          <CostEstimate info={info} model={draft.model} duration={0} analysis label="Analyse du code" />
        </>
      )}
      <button type="button" className="btn ghost" disabled={importing || !!analyzing || !draft.repoUrl.trim()} onClick={importRepo}>
        {importing ? 'Import…' : draft.repoDone ? 'Ré-importer' : 'Importer'}
      </button>
      {analyzing && <p className="hint" role="status">Analyse du code en cours : {analyzing}</p>}
      {note && <p className="hint" role="status">{note}</p>}
      {!note && draft.repoDone && <p className="hint">Dépôt importé : vous pouvez passer à l'étape suivante.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {draft.analysisText && (
        <details>
          <summary>Analyse du code transmise à la génération</summary>
          <pre>{draft.analysisText}</pre>
        </details>
      )}
    </section>
  );
}
