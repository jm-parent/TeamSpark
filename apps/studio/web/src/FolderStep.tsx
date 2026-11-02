import { useEffect, useRef, useState } from 'react';
import { Button } from '@sparks/ui/Button';
import AnalysisRecap, { type AnalysisSummary, type Recap } from './AnalysisRecap';
import { startFolderAnalysis, waitForAnalysis } from './deckApi';
import type { Draft } from './draft';
import Err from './Err';
import Journal from './Journal';
import { dirFromFileList, scanFolder, zipFiles, type DirH, type ScanResult } from './folderScan';
import type { Activity } from './sparkyStore';

type Props = {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  fill: (values: Record<string, string>) => void;
  hidden: boolean;
  onBusy: (busy: boolean, activity?: Activity) => void;
};

type CodeAnalysis = AnalysisSummary & { useCase: string; features: string; markdown: string };
type Picked = { name: string; scan: ScanResult };

const mo = (n: number) => `${(n / 1_000_000).toFixed(1)} Mo`;
const hasPicker = typeof window !== 'undefined' && 'showDirectoryPicker' in window;
const isAbort = (e: unknown) => (e as Error).name === 'AbortError';

// Reste monté (masqué) hors de son étape : une analyse en cours survit à la navigation.
export default function FolderStep({ draft, update, fill, hidden, onBusy }: Props) {
  const [picked, setPicked] = useState<Picked>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [errorLog, setErrorLog] = useState<string[]>([]);
  const [result, setResult] = useState<Recap>();
  const abort = useRef<AbortController | undefined>(undefined);
  const fallbackInput = useRef<HTMLInputElement>(null);
  const busy = !!status;
  const activity = status
    ? status.startsWith('Lecture du dossier')
      ? { quoi: 'Je parcours le dossier choisi', pourquoi: 'pour repérer les fichiers de code utiles' }
      : { quoi: 'J’analyse le code du dossier', pourquoi: 'pour préparer les informations de votre vidéo' }
    : undefined;

  useEffect(() => onBusy(busy, activity), [busy, activity?.quoi, activity?.pourquoi, onBusy]);
  useEffect(() => () => abort.current?.abort(), []);

  async function scan(root: DirH) {
    setError('');
    setErrorLog([]);
    setPicked(undefined);
    setStatus('Lecture du dossier…');
    abort.current = new AbortController();
    try {
      const result = await scanFolder(root, {
        signal: abort.current.signal,
        onProgress: (p) => setStatus(`Lecture du dossier : ${p.visited} éléments parcourus, ${p.kept} fichiers retenus…`),
      });
      if (!result.files.size) throw new Error('Aucun fichier de code exploitable dans ce dossier.');
      setPicked({ name: root.name, scan: result });
    } catch (err) {
      if (!isAbort(err)) setError((err as Error).message);
    } finally {
      setStatus('');
    }
  }

  async function choose() {
    if (!hasPicker) return fallbackInput.current?.click();
    try {
      const handle = await (window as unknown as { showDirectoryPicker(o: object): Promise<DirH> }).showDirectoryPicker({ mode: 'read' });
      await scan(handle);
    } catch (err) {
      if (!isAbort(err)) setError((err as Error).message);
    }
  }

  async function analyze() {
    if (!picked) return;
    setError('');
    setErrorLog([]);
    setResult(undefined);
    abort.current = new AbortController();
    try {
      setStatus('Envoi du code…');
      const id = await startFolderAnalysis(zipFiles(picked.scan.files), picked.name);
      setStatus('Sparky est en train d’analyser…');
      const { analysis: a, durationMs } = await waitForAnalysis<CodeAnalysis>(id, abort.current.signal);
      fill({ title: picked.name, description: a.description, useCase: a.useCase, audience: a.audience, features: a.features });
      update({ repoContext: a.markdown, analysisText: a.markdown, folderName: picked.name, folderFileCount: picked.scan.files.size, folderDone: true });
      setResult({ ...a, durationMs });
    } catch (err) {
      if (!isAbort(err)) {
        setError((err as Error).message);
        setErrorLog((err as { log?: string[] }).log ?? []);
      }
    } finally {
      setStatus('');
    }
  }

  const s = picked?.scan;
  return (
    <section className="panel" hidden={hidden}>
      <h2>Analyser un dossier de code local</h2>
      <div className="drop">
        <b>{picked ? picked.name : 'Choisissez le dossier à analyser (souvent « src »)'}</b>
        <span>Les dossiers de build (bin, obj, Debug, Release, dist, node_modules…) et les fichiers secrets (.env, clés) sont ignorés.</span>
        <Button type="button" appearance="ghost" data-sparky="folderPick" disabled={busy} onClick={choose}>
          {picked ? 'Changer de dossier' : 'Choisir un dossier'}
        </Button>
        <input
          ref={fallbackInput}
          type="file"
          hidden
          multiple
          {...{ webkitdirectory: '' }}
          onChange={(e) => {
            const files = e.currentTarget.files;
            if (files?.length) void scan(dirFromFileList(files));
          }}
        />
      </div>
      {!hasPicker && <p className="hint">Votre navigateur énumère tout le dossier avant filtrage : sur un très gros dossier, préférez Chrome ou Edge.</p>}
      <p className="hint">Le code retenu est envoyé aux modèles GitHub Copilot pour l’analyse ; rien n’est lu au-delà du dossier choisi.</p>
      {s && (
        <div className="deck-recap">
          <p>
            <b>{s.files.size} fichiers retenus</b> ({mo(s.bytes)}).
            {s.truncated && ' Le dossier dépasse les limites : seuls les fichiers les plus proches de la racine ont été gardés.'}
          </p>
          {s.ignoredDirs.length > 0 && <p>Dossiers ignorés : {s.ignoredDirs.join(', ')}</p>}
        </div>
      )}
      <Button type="button" appearance="ghost" data-sparky="folderAnalyze" disabled={busy || !picked} onClick={analyze}>
        {busy ? 'En cours…' : draft.folderDone ? 'Ré-analyser' : 'Analyser le code'}
      </Button>
      {busy && (
        <>
          <p className="hint" role="status">{status}</p>
          <button type="button" className="link" onClick={() => abort.current?.abort()}>Annuler</button>
        </>
      )}
      {!busy && draft.folderDone && (
        <p className="hint" role="status">
          Dossier « {draft.folderName} » analysé ({draft.folderFileCount} fichiers). Relisez et complétez les champs aux étapes suivantes.
        </p>
      )}
      {result && <AnalysisRecap result={result} />}
      {error && <Err text={error} />}
      {error && errorLog.length > 0 && <Journal log={errorLog} open />}
      {draft.analysisText && (
        <details>
          <summary>Analyse du code transmise à la génération</summary>
          <pre>{draft.analysisText}</pre>
        </details>
      )}
    </section>
  );
}
