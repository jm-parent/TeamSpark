import { useEffect, useState } from 'react';
import { fetchSlide, startDeckAnalysis, waitForAnalysis } from './deckApi';
import type { Draft } from './draft';
import Journal from './Journal';

type Props = {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  fill: (values: Record<string, string>) => void;
  hidden: boolean;
  onBusy: (busy: boolean) => void;
  onSlides: (items: { file: File; caption: string }[]) => void;
};

// Reste monté (masqué) hors de son étape : une analyse en cours survit à la navigation.
export default function DeckStep({ draft, update, fill, hidden, onBusy, onSlides }: Props) {
  const [file, setFile] = useState<File>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [errorLog, setErrorLog] = useState<string[]>([]);
  const busy = !!status;

  useEffect(() => onBusy(busy), [busy, onBusy]);

  async function analyze() {
    if (!file) return;
    setError('');
    setErrorLog([]);
    setStatus('Envoi de la présentation…');
    try {
      const id = await startDeckAnalysis(file);
      const { title, analysis: a } = await waitForAnalysis(id, setStatus);
      setStatus('Chargement des slides…');
      const picked = await Promise.all(a.slides.map(async (s) => ({ file: await fetchSlide(id, s.n), caption: s.caption })));
      fill({ title, description: a.description, useCase: a.useCase, audience: a.audience, features: a.features });
      update({ repoContext: a.markdown, analysisText: a.markdown, deckJobId: id, deckSlideCount: a.slideCount, deckDone: true });
      onSlides(picked);
    } catch (err) {
      setError((err as Error).message);
      setErrorLog((err as { log?: string[] }).log ?? []);
    } finally {
      setStatus('');
    }
  }

  return (
    <section className="panel" hidden={hidden}>
      <h2>Importer une présentation PowerPoint</h2>
      <label className="drop">
        <b>{file ? file.name : <>Glissez votre présentation ici, ou <u>parcourez vos fichiers</u></>}</b>
        <span>.pptx · 30 Mo max · 40 slides rendues au plus</span>
        <input type="file" accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" onChange={(e) => setFile(e.currentTarget.files?.[0])} />
      </label>
      <p className="hint">Le contenu de la présentation (texte, notes et images des slides) est envoyé aux modèles GitHub Copilot pour l’analyse.</p>
      <button type="button" className="btn ghost" disabled={busy || !file} onClick={analyze}>
        {busy ? 'Analyse…' : draft.deckDone ? 'Ré-analyser' : 'Analyser la présentation'}
      </button>
      {busy && <p className="hint" role="status">{status}</p>}
      {!busy && draft.deckDone && <p className="hint" role="status">Présentation analysée ({draft.deckSlideCount} slides). Relisez et complétez les champs aux étapes suivantes.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {error && errorLog.length > 0 && <Journal log={errorLog} open />}
    </section>
  );
}
