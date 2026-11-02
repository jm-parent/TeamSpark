import { useRef, useState, type ReactNode } from 'react';
import { errorMessage, type Theme, type ThemeChanges, type ThemeProposal } from '../api.ts';
import { COLORS_MAX, IMPORT_ACCEPT, ThemeForm, analyseThemeFiles, isImportable } from '../components/ThemeForm.tsx';
import { useNotify } from '../notify.tsx';
import { Button } from '@sparks/ui/Button';
import { Card } from '@sparks/ui/MagellanCard';
import { Heading } from '@sparks/ui/Heading';

type Mode = 'choice' | 'upload' | 'custom';

function Icone({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

function IconeImport() {
  return <Icone><path d="M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" /></Icone>;
}

function IconeReglages() {
  return (
    <Icone>
      <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h10M18 18h2" />
      <circle cx="16" cy="6" r="2" />
      <circle cx="10" cy="12" r="2" />
      <circle cx="16" cy="18" r="2" />
    </Icone>
  );
}

function IconePalette() {
  return (
    <Icone>
      <path d="M12 3a9 9 0 1 0 0 18c1 0 1.5-.7 1.5-1.5 0-.4-.2-.8-.4-1.1-.2-.3-.4-.6-.4-1 0-.8.7-1.4 1.5-1.4H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8z" />
      <circle cx="7.5" cy="10.5" r="1" />
      <circle cx="12" cy="7.5" r="1" />
      <circle cx="16.5" cy="10.5" r="1" />
    </Icone>
  );
}

function EntetePage({ titre, description }: { titre: string; description: string }) {
  return (
    <header className="script-entete">
      <Heading level={1} className="script-titre">
        {titre}
      </Heading>
      <p className="muted script-description">{description}</p>
    </header>
  );
}

function TitreBloc({ icone, titre }: { icone: ReactNode; titre: string }) {
  return (
    <div className="script-bloc-titre">
      <span className="script-bloc-icone" aria-hidden="true">
        {icone}
      </span>
      <Heading level={2} size="small">
        {titre}
      </Heading>
    </div>
  );
}

// Choix de design, appliqué au storyboard dès qu'il existe (il peut encore être en cours de rédaction).
// `ai` garde le thème rédigé par l'IA, sans modification.
export type DesignChoice =
  | { kind: 'detect'; proposal: ThemeProposal }
  | { kind: 'custom'; changes: ThemeChanges }
  | { kind: 'ai' };

// La détection complète le thème existant sans l'écraser à vide.
export function designChanges(theme: Theme, choice: Exclude<DesignChoice, { kind: 'ai' }>): ThemeChanges {
  if (choice.kind === 'custom') return choice.changes;
  const { proposal } = choice;
  const design = Object.fromEntries(
    Object.entries({ ...theme.design, ...proposal.design }).filter(([, v]) => v),
  ) as ThemeChanges['design'];
  return {
    nom: proposal.nom ?? theme.nom,
    ambiance: proposal.ambiance ?? theme.ambiance,
    couleurs: proposal.couleurs?.length ? proposal.couleurs.slice(0, COLORS_MAX) : theme.couleurs,
    design: design && Object.keys(design).length ? design : null,
  };
}

// Entre le script validé et la timeline.
export function ThemeDesignScreen({
  jobId,
  theme,
  onChoose,
}: {
  jobId: string;
  theme: Theme;
  onChoose: (choice: DesignChoice) => Promise<void>;
}) {
  const [mode, setMode] = useState<Mode>('choice');

  if (mode === 'upload') {
    return <DetectDesign jobId={jobId} onBack={() => setMode('choice')} onChoose={onChoose} />;
  }

  if (mode === 'custom') {
    return (
      <div className="script-ecran">
        <EntetePage titre="Personnaliser le thème" description="Ajustez le thème puis validez pour passer à la timeline." />
        <Card className="script-bloc theme-design-custom">
          <Card.Body>
            <ThemeForm
              jobId={jobId}
              theme={theme}
              submitLabel="Valider le design"
              withImport={false}
              onCancel={() => setMode('choice')}
              onSave={(changes) => onChoose({ kind: 'custom', changes })}
            />
          </Card.Body>
        </Card>
      </div>
    );
  }

  return (
    <div className="script-ecran">
      <EntetePage
        titre="Définir le design"
        description="Ce thème guide la génération de toutes les maquettes. Choisissez comment le définir."
      />
      <Card className="script-bloc">
        <Card.Header>
          <TitreBloc icone={<IconePalette />} titre="Choisir une méthode" />
        </Card.Header>
        <Card.Body>
          <div className="design-choices" role="group" aria-label="Méthodes de définition du design">
            <button type="button" className="design-card" onClick={() => setMode('upload')}>
              <span className="model-card-icone" aria-hidden="true">
                <IconeImport />
              </span>
              <span className="model-card-titre">Détecter depuis un fichier</span>
              <span className="model-card-description">
                Importez des captures, un PDF ou un PPTX : couleurs et style sont extraits automatiquement.
              </span>
            </button>
            <button type="button" className="design-card" onClick={() => setMode('custom')}>
              <span className="model-card-icone" aria-hidden="true">
                <IconeReglages />
              </span>
              <span className="model-card-titre">Personnaliser</span>
              <span className="model-card-description">Choisissez vous-même le nom, l’ambiance, les couleurs et le style.</span>
            </button>
          </div>
        </Card.Body>
        <Card.Footer className="actions">
          <span className="spacer" />
          <Button appearance="secondary" onClick={() => void onChoose({ kind: 'ai' })}>
            Laisser l’IA décider
          </Button>
        </Card.Footer>
      </Card>
    </div>
  );
}

function DetectDesign({ jobId, onBack, onChoose }: { jobId: string; onBack: () => void; onChoose: (choice: DesignChoice) => Promise<void> }) {
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const notify = useNotify();
  const fileInput = useRef<HTMLInputElement>(null);

  function addFiles(list: FileList | File[]) {
    const all = Array.from(list);
    const ok = all.filter(isImportable);
    setFiles(ok);
    if (ok.length < all.length) notify('warning', 'Certains fichiers ne sont pas acceptés (PNG, JPEG, WebP, PDF, PPTX).');
  }

  async function detect() {
    setBusy(true);
    try {
      const proposal = await analyseThemeFiles(jobId, files);
      if (!proposal.nom && !proposal.ambiance && !proposal.couleurs?.length && !proposal.design) {
        throw new Error('Aucun design détecté dans ces fichiers.');
      }
      await onChoose({ kind: 'detect', proposal });
    } catch (e) {
      notify('error', errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <div className="script-ecran">
      <EntetePage titre="Détecter le design" description="Le design détecté sera appliqué au thème." />
      <Card className="script-bloc">
        <Card.Header>
          <TitreBloc icone={<IconeImport />} titre="Fichiers de design" />
        </Card.Header>
        <Card.Body>
          <div
            className={`theme-dropzone design-dropzone${dragging ? ' is-dragging' : ''}`}
            role="button"
            tabIndex={busy ? -1 : 0}
            aria-disabled={busy}
            aria-label="Zone d’import : glissez vos fichiers ici ou cliquez pour choisir"
            onClick={() => !busy && fileInput.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !busy) {
                e.preventDefault();
                fileInput.current?.click();
              }
            }}
            onDragOver={(e) => {
              if (busy) return;
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!busy) addFiles(e.dataTransfer.files);
            }}
          >
            <strong>Glissez vos fichiers ici</strong>
            <span className="muted small">ou cliquez pour choisir</span>
            {files.length > 0 && (
              <ul className="theme-dropzone-files">
                {files.map((f) => (
                  <li key={f.name + f.size}>{f.name}</li>
                ))}
              </ul>
            )}
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={IMPORT_ACCEPT}
              aria-label="Fichiers de design"
              hidden
              disabled={busy}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                addFiles(e.target.files ?? []);
                e.target.value = '';
              }}
            />
          </div>
        </Card.Body>
        <Card.Footer className="actions">
          <Button appearance="secondary" onClick={onBack} disabled={busy}>
            Annuler
          </Button>
          <span className="spacer" />
          <Button className="next-button" disabled={!files.length || busy} onClick={() => void detect()}>
            {busy ? 'Détection…' : 'Détecter et continuer'}
          </Button>
        </Card.Footer>
      </Card>
    </div>
  );
}
