import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createStoryboard, errorMessage, improveScript, SCRIPT_MAX, saveDraft } from '../api.ts';
import { Button } from '@sparks/ui/Button';
import { Textarea } from '@sparks/ui/Textarea';
import { Dialog } from '@sparks/ui/Dialog';
import { Badge } from '@sparks/ui/Badge';
import { Card } from '@sparks/ui/MagellanCard';
import { Heading } from '@sparks/ui/Heading';
import { TEMPLATES } from '../templates.ts';
import { useNotify } from '../notify.tsx';

// Délai entre la dernière frappe et l'enregistrement du brouillon.
const DRAFT_DELAY_MS = 800;
// Durée de l'écriture d'un modèle dans l'éditeur, quelle que soit sa longueur.
const DUREE_ECRITURE_MS = 1100;

// Une forme par modèle, repérée par son identifiant dans templates.ts.
const FORMES_MODELE: Record<string, ReactNode> = {
  lancement: <path d="M12 2c3 2 5 6 5 10l-2 3h-6l-2-3c0-4 2-8 5-10zM12 9.5v.01M9 15l-2 4 3-1M15 15l2 4-3-1" />,
  fonctionnalite: <path d="M13 2L4 14h7l-1 8 9-12h-7z" />,
  equipe: <path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M17 11a2.5 2.5 0 1 0 0-5M16 14c2.8 0 5 2.2 5 5" />,
  tutoriel: <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 5v16" />,
  'projet-client': (
    <>
      <circle cx="6" cy="5" r="2" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="19" r="2" />
      <path d="M6 7v10M6 10c0 3 12 2 12 7" />
    </>
  ),
};

function IconeModele({ id }: { id: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {FORMES_MODELE[id]}
    </svg>
  );
}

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

function IconeEditeur() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 20h4L19 9l-4-4L4 16z" />
    </svg>
  );
}

type Props = {
  script: string;
  sessionId: string;
  onScript: (script: string) => void;
  onCreated: (jobId: string) => void;
};

export function ScriptScreen({ script, sessionId, onScript, onCreated }: Props) {
  const [previous, setPrevious] = useState<string | null>(null);
  const [improving, setImproving] = useState(false);
  const [creating, setCreating] = useState(false);
  const notify = useNotify();
  // Modèle en attente de confirmation : un script déjà saisi n'est remplacé qu'après accord.
  const [modelePropose, setModelePropose] = useState<{ label: string; script: string } | null>(null);
  const draftTimer = useRef<number | undefined>(undefined);
  // Modèle en cours d'écriture : son texte se révèle dans l'éditeur avant d'être enregistré.
  const [ecriture, setEcriture] = useState<{ texte: string; ecrit: number } | null>(null);
  const editeur = useRef<HTMLTextAreaElement>(null);

  const busy = improving || creating || ecriture !== null;
  const empty = script.trim() === '';
  const affiche = ecriture ? ecriture.texte.slice(0, ecriture.ecrit) : script;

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

  // Lance l'écriture du modèle ; les préférences « réduire les animations » insèrent le texte d'un coup.
  const ecrire = (texte: string) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      edit(texte);
      return;
    }
    editeur.current?.focus();
    setEcriture({ texte, ecrit: 0 });
  };

  // Le texte s'écrit caractère par caractère ; le script n'est enregistré qu'une fois l'écriture terminée.
  useEffect(() => {
    if (ecriture === null) return;
    const { texte } = ecriture;
    const debut = performance.now();
    let image = 0;
    const avancer = (instant: number) => {
      const avancement = Math.min(1, (instant - debut) / DUREE_ECRITURE_MS);
      if (avancement < 1) {
        setEcriture({ texte, ecrit: Math.floor(texte.length * avancement) });
        image = requestAnimationFrame(avancer);
      } else {
        setEcriture(null);
        edit(texte);
      }
    };
    image = requestAnimationFrame(avancer);
    return () => cancelAnimationFrame(image);
  }, [ecriture?.texte]);

  // Suit la fin du texte écrit pour que la frappe reste visible dans la zone de défilement.
  useEffect(() => {
    const zone = editeur.current;
    if (ecriture && zone) zone.scrollTop = zone.scrollHeight;
  }, [ecriture?.ecrit]);

  const useTemplate = (modele: { label: string; script: string }) => {
    if (script === modele.script) return;
    if (!empty) {
      setModelePropose(modele);
      return;
    }
    ecrire(modele.script);
  };

  const improve = async () => {
    setImproving(true);
    try {
      const { script: improved } = await improveScript(script);
      setPrevious(script);
      onScript(improved);
      autosave(improved);
    } catch (e) {
      notify('error', errorMessage(e));
    } finally {
      setImproving(false);
    }
  };

  const next = async () => {
    // Un brouillon en attente ferait réapparaître la session après la création.
    window.clearTimeout(draftTimer.current);
    setCreating(true);
    try {
      const { id } = await createStoryboard(script, sessionId);
      onCreated(id);
    } catch (e) {
      notify('error', errorMessage(e));
      setCreating(false);
      autosave(script);
    }
  };

  return (
    <div className="script-ecran">
      <header className="script-entete">
        <Heading level={1} className="script-titre">
          Rédiger votre script
        </Heading>
        <p className="muted script-description">
          Décrivez la vidéo scène par scène ou partez d’un modèle prêt à l’emploi pour alimenter l’intelligence visuelle de Sparks.
        </p>
      </header>

      <Card className="script-bloc">
        <Card.Header>
          <div className="script-bloc-titre">
            <span className="script-bloc-icone" aria-hidden="true">
              <IconeGrille />
            </span>
            <Heading level={2} size="small">
              Partir d’un modèle
            </Heading>
            <Badge tone="info">MODÈLES RAPIDES</Badge>
          </div>
        </Card.Header>
        <Card.Body>
          <p className="muted small">Injectez une structure narrative prédéfinie.</p>
          <div className="script-bloc-sous muted small">
            <span>Sélection thématique recommandée</span>
            <span>Préréglages prêts à l’emploi</span>
          </div>
          <div className="model-cards" role="group" aria-label="Modèles de structures vidéo">
            {TEMPLATES.map((t) => (
              <button key={t.id} type="button" className="model-card" disabled={busy} onClick={() => useTemplate(t)}>
                <span className="model-card-head">
                  <span className="model-card-icone" aria-hidden="true">
                    <IconeModele id={t.id} />
                  </span>
                  <span className="model-card-titre">{t.label}</span>
                </span>
                <span className="model-card-description">{t.description}</span>
              </button>
            ))}
          </div>
        </Card.Body>
      </Card>

      <Card className="script-bloc">
        <Card.Header>
          <div className="script-bloc-titre">
            <span className="script-bloc-icone" aria-hidden="true">
              <IconeEditeur />
            </span>
            <Heading level={2} size="small">
              Éditeur de scénario
            </Heading>
          </div>
        </Card.Header>
        <Card.Body>
          <p className="muted small">Format libre avec guide temporel et actions par scène.</p>
          <label className="script-editeur">
            <span className="sr-only">Script</span>
            <Textarea
              ref={editeur}
              className="script-field"
              data-tour="script-field"
              rows={14}
              maxLength={SCRIPT_MAX}
              value={affiche}
              disabled={improving || creating}
              readOnly={ecriture !== null}
              onChange={(e) => edit(e.target.value)}
              placeholder="Thème : …&#10;Scène 1 (8 s) : Titre — ce qui se passe. Animation : …"
            />
          </label>
          <p className="muted small counter">
            {affiche.length} / {SCRIPT_MAX} caractères
          </p>
        </Card.Body>
        <Card.Footer className="actions">
          <Button type="button" appearance="secondary" disabled={busy || empty} onClick={improve}>
            <span className="icone-ia" aria-hidden="true">
              <IconeEtincelle />
            </span>{' '}
            {improving ? 'Amélioration…' : 'Améliorer avec l’IA'}
          </Button>
          {previous !== null && (
            <Button type="button" appearance="secondary" disabled={busy} onClick={() => edit(previous)}>
              Annuler l’amélioration
            </Button>
          )}
          <span className="spacer" />
          <Button type="button" className="next-button" data-tour="script-suivant" disabled={busy || empty} onClick={next}>
            {creating ? 'Création…' : 'Valider le script & Continuer'}
          </Button>
        </Card.Footer>
      </Card>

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
                ecrire(modelePropose.script);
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
    </div>
  );
}
