import { useEffect, useState } from 'react';
import { Button } from '@sparks/ui/Button';
import { Input } from '@sparks/ui/Input';
import AnalysisRecap, { type AnalysisSummary, type Recap } from './AnalysisRecap';
import Err from './Err';
import type { Draft } from './draft';
import { waitForAnalysis } from './deckApi';
import type { Activity } from './sparkyStore';

type RepoImport = { fields: Record<string, string>; context: string; repo: { source: string; isPublic: boolean; hasReadme: boolean } };
type Analysis = AnalysisSummary & { useCase: string; features: string; markdown: string };

type Props = {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  fill: (values: Record<string, string>) => void;
  hidden: boolean;
  onBusy: (busy: boolean, activity?: Activity) => void;
};

// Reste monté (masqué) hors de son étape : une analyse en cours survit à la navigation.
export default function RepoStep({ draft, update, fill, hidden, onBusy }: Props) {
  const [token, setToken] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [analyzing, setAnalyzing] = useState('');
  const [result, setResult] = useState<Recap>();

  const busy = importing || !!analyzing;
  const activity = analyzing
    ? { quoi: 'J’analyse le code du dépôt', pourquoi: 'pour comprendre le projet et préparer la vidéo' }
    : importing
      ? { quoi: 'J’importe votre dépôt', pourquoi: 'pour récupérer son contexte' }
      : undefined;

  useEffect(() => onBusy(busy, activity), [busy, activity?.quoi, activity?.pourquoi, onBusy]);

  async function analyzeCode(baseContext: string) {
    setAnalyzing('Sparky est en train d’analyser…');
    try {
      const start = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: draft.repoUrl, token }),
      });
      const { id, error: err } = await start.json();
      if (!start.ok) throw new Error(err ?? 'Analyse impossible.');
      const { analysis, durationMs } = await waitForAnalysis<Analysis>(id);
      const a = analysis;
      fill({ useCase: a.useCase, audience: a.audience, features: a.features });
      update({ repoContext: a.markdown + '\n\n' + baseContext, analysisText: a.markdown });
      setResult({ ...a, durationMs });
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
    setResult(undefined);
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
          <Input
            data-sparky="repoUrl"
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
          <Input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Lecture seule suffit" />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={draft.wantAnalysis} onChange={(e) => update({ wantAnalysis: e.target.checked })} /> Analyser le code avec l'IA (cas d'usage, navigation, écrans ; quelques minutes)
      </label>
      <Button type="button" appearance="ghost" data-sparky="repoImport" disabled={importing || !!analyzing || !draft.repoUrl.trim()} onClick={importRepo}>
        {importing ? 'Import…' : draft.repoDone ? 'Ré-importer' : 'Importer'}
      </Button>
      {analyzing && <p className="hint" role="status">{analyzing}</p>}
      {note && <p className="hint" role="status">{note}</p>}
      {!note && draft.repoDone && <p className="hint">Dépôt importé : vous pouvez passer à l'étape suivante.</p>}
      {result && <AnalysisRecap result={result} />}
      {error && <Err text={error} />}
      {draft.analysisText && (
        <details>
          <summary>Analyse du code transmise à la génération</summary>
          <pre>{draft.analysisText}</pre>
        </details>
      )}
    </section>
  );
}
