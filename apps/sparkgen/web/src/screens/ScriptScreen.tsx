import { useEffect, useRef, useState } from 'react';
import { createBranchingExampleStoryboard, createExampleStoryboard, createStoryboard, errorMessage, getDemo, improveScript, SCRIPT_MAX, saveDraft } from '../api.ts';
import { Button } from '@sparks/ui/Button';
import { Textarea } from '@sparks/ui/Textarea';
import { Mascot } from '../mascot/Mascot.tsx';
import { TEMPLATES } from '../templates.ts';

// Délai entre la dernière frappe et l'enregistrement du brouillon.
const DRAFT_DELAY_MS = 800;

type Props = {
  script: string;
  sessionId: string;
  onScript: (script: string) => void;
  onCreated: (jobId: string) => void;
  onDemo: (demoId: string) => void;
};

export function ScriptScreen({ script, sessionId, onScript, onCreated, onDemo }: Props) {
  const [previous, setPrevious] = useState<string | null>(null);
  const [improving, setImproving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demoId, setDemoId] = useState<string | null>(null);
  const draftTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    getDemo()
      .then((d) => setDemoId(d.available ? d.id : null))
      .catch(() => {});
  }, []);

  const busy = improving || creating;
  const empty = script.trim() === '';

  // Un brouillon par session : seule la saisie le déclenche, jamais l'ouverture d'un script existant.
  const autosave = (text: string) => {
    window.clearTimeout(draftTimer.current);
    draftTimer.current = window.setTimeout(() => saveDraft(sessionId, text).catch(() => {}), DRAFT_DELAY_MS);
  };

  const edit = (next: string) => {
    onScript(next);
    setPrevious(null);
    autosave(next);
  };

  const useTemplate = (text: string) => {
    if (!empty && script !== text && !window.confirm('Remplacer le script actuel par ce modèle ?')) return;
    edit(text);
    setError(null);
  };

  const improve = async () => {
    setImproving(true);
    setError(null);
    try {
      const { script: improved } = await improveScript(script);
      setPrevious(script);
      onScript(improved);
      autosave(improved);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setImproving(false);
    }
  };

  const next = async () => {
    // Un brouillon en attente ferait réapparaître la session après la création.
    window.clearTimeout(draftTimer.current);
    setCreating(true);
    setError(null);
    try {
      const { id } = await createStoryboard(script, sessionId);
      onCreated(id);
    } catch (e) {
      setError(errorMessage(e));
      setCreating(false);
      autosave(script);
    }
  };

  const loadExample = async (create: () => Promise<{ id: string }>) => {
    setCreating(true);
    setError(null);
    try {
      const { id } = await create();
      onCreated(id);
    } catch (e) {
      setError(errorMessage(e));
      setCreating(false);
    }
  };

  return (
    <>
    <section className="panel script">
      <h2>Votre script</h2>
      <Mascot signal={busy ? 'ai' : error ? 'error' : 'idle'} />
      <p className="muted">
        Décrivez la vidéo scène par scène : ce qui se passe, la durée de chaque scène, les animations et le thème visuel.
        Exemple : <em>Scène 1 (8 s) : Le constat — … Animation : le titre glisse depuis la gauche.</em>
      </p>

      <div className="templates" role="group" aria-label="Histoires pré-construites">
        <span className="muted small">Partir d’une histoire :</span>
        {TEMPLATES.map((t) => (
          <Button key={t.id} type="button" appearance="secondary" className="chip" disabled={busy} onClick={() => useTemplate(t.script)}>
            {t.label}
          </Button>
        ))}
        <Button type="button" appearance="secondary" className="chip" disabled={busy} onClick={() => loadExample(createExampleStoryboard)}>
          Exemple : météo (interactif)
        </Button>
        <Button type="button" appearance="secondary" className="chip" disabled={busy} onClick={() => loadExample(createBranchingExampleStoryboard)}>
          Exemple : embranchements (2 fins)
        </Button>
      </div>

      <label>
        <span className="sr-only">Script</span>
        <Textarea
          className="script-field"
          data-tour="script-field"
          rows={14}
          maxLength={SCRIPT_MAX}
          value={script}
          disabled={busy}
          onChange={(e) => edit(e.target.value)}
          placeholder="Thème : …&#10;Scène 1 (8 s) : Titre — ce qui se passe. Animation : …"
        />
      </label>
      <p className="muted small counter">
        {script.length} / {SCRIPT_MAX} caractères
      </p>

      {error && <p className="alert" role="alert">{error}</p>}

      <div className="actions">
        <Button type="button" appearance="secondary" disabled={busy || empty} onClick={improve}>
          {improving ? 'Amélioration…' : 'Améliorer avec l’IA'}
        </Button>
        {previous !== null && (
          <Button type="button" appearance="secondary" disabled={busy} onClick={() => edit(previous)}>
            Annuler l’amélioration
          </Button>
        )}
        <span className="spacer" />
        <Button type="button" data-tour="script-suivant" disabled={busy || empty} onClick={next}>
          {creating ? 'Création…' : 'Suivant →'}
        </Button>
      </div>
    </section>
    {demoId && (
      <div className="demo-entry">
        <p className="muted small">Démonstration guidée : elle rejoue le parcours sur une vidéo déjà préparée, sans consommer de tokens.</p>
        <Button type="button" appearance="secondary" disabled={busy} onClick={() => onDemo(demoId)}>
          Lancer la démonstration
        </Button>
      </div>
    )}
    </>
  );
}
