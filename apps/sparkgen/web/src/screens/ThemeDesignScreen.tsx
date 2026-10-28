import { useRef, useState } from 'react';
import { errorMessage, type Theme, type ThemeChanges, type ThemeProposal } from '../api.ts';
import { COLORS_MAX, IMPORT_ACCEPT, ThemeForm, analyseThemeFiles, isImportable } from '../components/ThemeForm.tsx';

type Mode = 'choice' | 'upload' | 'custom';

// Choix de design, appliqué au storyboard dès qu'il existe (il peut encore être en cours de rédaction).
export type DesignChoice = { kind: 'detect'; proposal: ThemeProposal } | { kind: 'custom'; changes: ThemeChanges };

// La détection complète le thème existant sans l'écraser à vide.
export function designChanges(theme: Theme, choice: DesignChoice): ThemeChanges {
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

// Entre le script validé et la timeline. `generating` : le storyboard se rédige encore en arrière-plan.
export function ThemeDesignScreen({
  jobId,
  theme,
  generating,
  notice,
  onChoose,
}: {
  jobId: string;
  theme: Theme;
  generating: boolean;
  notice?: string | null;
  onChoose: (choice: DesignChoice) => Promise<void>;
}) {
  const [mode, setMode] = useState<Mode>('choice');

  if (mode === 'upload') {
    return <DetectDesign jobId={jobId} onBack={() => setMode('choice')} onChoose={onChoose} />;
  }

  if (mode === 'custom') {
    return (
      <section className="panel theme-design theme-design-custom">
        <h2>Personnaliser le thème</h2>
        <p className="muted">Ce thème guide la génération de toutes les maquettes. Ajustez-le puis validez pour passer à la timeline.</p>
        <ThemeForm
          jobId={jobId}
          theme={theme}
          submitLabel="Valider le design"
          withImport={false}
          onCancel={() => setMode('choice')}
          onSave={(changes) => onChoose({ kind: 'custom', changes })}
        />
      </section>
    );
  }

  return (
    <section className="panel theme-design">
      <h2>Définir le design</h2>
      <p className="muted">Ce thème guide la génération de toutes les maquettes. Choisissez comment le définir.</p>
      {generating && <p className="muted small" role="status">Le storyboard se rédige en arrière-plan.</p>}
      {notice && <p className="alert" role="alert">{notice}</p>}
      <div className="design-choices">
        <button type="button" className="design-card" onClick={() => setMode('upload')}>
          <strong>Détecter depuis un fichier</strong>
          <span className="muted">Importez des captures, un PDF ou un PPTX : couleurs et style sont extraits automatiquement.</span>
        </button>
        <button type="button" className="design-card" onClick={() => setMode('custom')}>
          <strong>Personnaliser</strong>
          <span className="muted">Choisissez vous-même le nom, l’ambiance, les couleurs et le style.</span>
        </button>
      </div>
    </section>
  );
}

function DetectDesign({ jobId, onBack, onChoose }: { jobId: string; onBack: () => void; onChoose: (choice: DesignChoice) => Promise<void> }) {
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  function addFiles(list: FileList | File[]) {
    const all = Array.from(list);
    const ok = all.filter(isImportable);
    setFiles(ok);
    setError(ok.length < all.length ? 'Certains fichiers ne sont pas acceptés (PNG, JPEG, WebP, PDF, PPTX).' : null);
  }

  async function detect() {
    setBusy(true);
    setError(null);
    try {
      const proposal = await analyseThemeFiles(jobId, files);
      if (!proposal.nom && !proposal.ambiance && !proposal.couleurs?.length && !proposal.design) {
        throw new Error('Aucun design détecté dans ces fichiers.');
      }
      await onChoose({ kind: 'detect', proposal });
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <section className="panel theme-design">
      <h2>Détecter le design</h2>
      <p className="muted">Importez des captures, un PDF ou un PPTX. Le design détecté sera appliqué au thème.</p>
      {error && <p className="alert" role="alert">{error}</p>}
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
      <div className="design-actions">
        <button type="button" className="secondary" onClick={onBack} disabled={busy}>
          Annuler
        </button>
        <button type="button" disabled={!files.length || busy} onClick={() => void detect()}>
          {busy ? 'Détection…' : 'Détecter et continuer'}
        </button>
      </div>
    </section>
  );
}
