import { useEffect, useState } from 'react';
import { fetchSlide, startDeckAnalysis, waitForAnalysis, type DeckAnalysis } from './deckApi';
import type { Draft } from './draft';
import Err from './Err';
import Journal from './Journal';
import type { Activity } from './sparkyStore';

type Props = {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  fill: (values: Record<string, string>) => void;
  hidden: boolean;
  onBusy: (busy: boolean, activity?: Activity) => void;
  onSlides: (items: { file: File; caption: string }[]) => void;
};

// Reste monté (masqué) hors de son étape : une analyse en cours survit à la navigation.
export default function DeckStep({ draft, update, fill, hidden, onBusy, onSlides }: Props) {
  const [file, setFile] = useState<File>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [errorLog, setErrorLog] = useState<string[]>([]);
  const [result, setResult] = useState<DeckAnalysis>();
  const busy = !!status;
  const activity = status.startsWith('Envoi de la présentation')
    ? { quoi: 'J’envoie votre présentation', pourquoi: 'pour démarrer son analyse' }
    : status.startsWith('Chargement des slides')
      ? { quoi: 'Je récupère les diapositives', pourquoi: 'pour compléter les informations de votre vidéo' }
      : status
        ? { quoi: 'J’analyse le contenu de la présentation', pourquoi: 'pour préparer les informations de votre vidéo' }
        : undefined;

  useEffect(() => onBusy(busy, activity), [busy, activity?.quoi, activity?.pourquoi, onBusy]);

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
      // Le storyboard proposé devient le « contenu souhaité », modifiable à l'étape Style, et sert de fil narratif à /brag.
      const storyboard = a.sequences.map((s, i) => `${i + 1}. ${[s.title, s.description].filter(Boolean).join(' — ')}`).join('\n');
      update({ repoContext: a.markdown, analysisText: a.markdown, deckJobId: id, deckSlideCount: a.slideCount, deckDone: true, ...(storyboard && { focus: storyboard }) });
      setResult(a);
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
      <label className="drop" data-sparky="deckFile">
        <b>{file ? file.name : <>Glissez votre présentation ici, ou <u>parcourez vos fichiers</u></>}</b>
        <span>.pptx · 30 Mo max · 40 slides rendues au plus</span>
        <input type="file" accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation" onChange={(e) => setFile(e.currentTarget.files?.[0])} />
      </label>
      <p className="hint">Le contenu de la présentation (texte, notes et images des slides) est envoyé aux modèles GitHub Copilot pour l’analyse.</p>
      <button type="button" className="btn ghost" data-sparky="deckAnalyze" disabled={busy || !file} onClick={analyze}>
        {busy ? 'Analyse…' : draft.deckDone ? 'Ré-analyser' : 'Analyser la présentation'}
      </button>
      {busy && <p className="hint" role="status">{status}</p>}
      {!busy && draft.deckDone && (
        <>
          <p className="hint" role="status">
            Présentation analysée ({draft.deckSlideCount > 0 ? `${draft.deckSlideCount} slides` : 'texte et notes uniquement, aperçus des slides indisponibles'}). Relisez et complétez les champs aux étapes suivantes.
          </p>
          {result && (
            <div className="deck-recap">
              {result.description && <p><b>Ce que l’IA a compris :</b> {result.description}</p>}
              {result.audience && <p><b>Public :</b> {result.audience}</p>}
              {result.sequences.length > 0 && (
                <>
                  <p><b>Proposition de vidéo</b> (modifiable à l’étape « Style &amp; durée ») :</p>
                  <ol>
                    {result.sequences.map((s, i) => (
                      <li key={i}><b>{s.title}</b>{s.description && ` — ${s.description}`}</li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          )}
        </>
      )}
      {error && <Err text={error} />}
      {error && errorLog.length > 0 && <Journal log={errorLog} open />}
    </section>
  );
}
