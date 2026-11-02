import { useEffect, useRef, useState } from 'react';
import { createBranchingExampleStoryboard, createExampleStoryboard, createStoryboard, errorMessage, getDemo, improveScript, SCRIPT_MAX, saveDraft } from '../api.ts';
import { Button } from '@sparks/ui/Button';
import { Textarea } from '@sparks/ui/Textarea';
import { Dialog } from '@sparks/ui/Dialog';
import { countScenes, TEMPLATES } from '../templates.ts';

// Délai entre la dernière frappe et l'enregistrement du brouillon.
const DRAFT_DELAY_MS = 800;

// Exemples générés côté serveur : ils n'ont pas de script local, donc pas de nombre de scènes affiché.
const EXEMPLES = [
  { id: 'meteo', label: 'Météo Live', description: 'Visualisation de données géolocalisées', badge: 'Interactif', create: createExampleStoryboard },
  { id: 'embranchements', label: '2 Fins', description: 'Choix multiples et vidéo interactive', badge: 'Branching', create: createBranchingExampleStoryboard },
];

function IconeEtincelle() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
    </svg>
  );
}

function IconeGrille() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="currentColor">
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  );
}

function IconeLecture() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="9" />
      <path d="M10 8.5v7l5.5-3.5z" fill="currentColor" />
    </svg>
  );
}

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
  // Modèle en attente de confirmation : un script déjà saisi n'est remplacé qu'après accord.
  const [modelePropose, setModelePropose] = useState<{ label: string; script: string } | null>(null);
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

  const useTemplate = (modele: { label: string; script: string }) => {
    if (!empty && script !== modele.script) {
      setModelePropose(modele);
      return;
    }
    edit(modele.script);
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
    {demoId && (
      <div className="demo-banner">
        <span className="demo-banner-icon" aria-hidden="true"><IconeEtincelle /></span>
        <div className="demo-banner-texte">
          <p className="demo-banner-ligne">
            <span className="demo-banner-badge">Nouveau sur Sparks ?</span>
            <span className="muted small">Parcours instantané sans engagement</span>
          </p>
          <p className="demo-banner-message">
            Testez le flux avec une vidéo pré-remplie, <strong>sans consommer de tokens.</strong>
          </p>
        </div>
        <Button type="button" appearance="secondary" className="demo-banner-action" disabled={busy} onClick={() => onDemo(demoId)}>
          Lancer la démo <IconeLecture />
        </Button>
      </div>
    )}
    <section className="panel script">
      <h2>Votre script</h2>
      <p className="muted">Structurez votre vidéo scène par scène ou sélectionnez un modèle prêt à l’emploi.</p>

      <h3 className="models-title"><IconeGrille /> Modèles de structures vidéo</h3>
      <div className="model-cards" role="group" aria-label="Modèles de structures vidéo">
        {TEMPLATES.map((t) => (
          <button key={t.id} type="button" className="model-card" disabled={busy} onClick={() => useTemplate(t)}>
            <span className="model-card-head">
              <span className="model-card-titre">{t.label}</span>
              <span className="model-card-meta">{countScenes(t.script)} scènes</span>
            </span>
            <span className="model-card-description">{t.description}</span>
          </button>
        ))}
        {EXEMPLES.map((ex) => (
          <button key={ex.id} type="button" className="model-card" disabled={busy} onClick={() => loadExample(ex.create)}>
            <span className="model-card-head">
              <span className="model-card-titre">{ex.label}</span>
              <span className="model-card-badge">{ex.badge}</span>
            </span>
            <span className="model-card-description">{ex.description}</span>
          </button>
        ))}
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
          <span className="icone-ia" aria-hidden="true"><IconeEtincelle /></span> {improving ? 'Amélioration…' : 'Améliorer avec l’IA'}
        </Button>
        {previous !== null && (
          <Button type="button" appearance="secondary" disabled={busy} onClick={() => edit(previous)}>
            Annuler l’amélioration
          </Button>
        )}
        <span className="spacer" />
        <Button type="button" className="next-button" data-tour="script-suivant" disabled={busy || empty} onClick={next}>
          {creating ? 'Création…' : 'Suivant'}
        </Button>
      </div>
    </section>
    <Dialog
      open={modelePropose !== null}
      title={modelePropose ? `Remplacer par le modèle ${modelePropose.label} ?` : ''}
      description="Le script en cours sera remplacé. Cette action ne peut pas être annulée."
      closeLabel="Fermer"
      dismissible
      onOpenChange={(ouvert) => {
        if (!ouvert) setModelePropose(null);
      }}
      footer={
        <div className="dialog-actions">
          <Button type="button" appearance="secondary" onClick={() => setModelePropose(null)}>
            Annuler
          </Button>
          <Button
            type="button"
            onClick={() => {
              if (modelePropose !== null) {
                edit(modelePropose.script);
                setError(null);
              }
              setModelePropose(null);
            }}
          >
            Remplacer
          </Button>
        </div>
      }
    >
      {null}
    </Dialog>
    </>
  );
}
