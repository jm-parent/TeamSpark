import { useRef, useState } from 'react';
import { errorMessage, importTheme, updateTheme, type Theme, type ThemeChanges, type ThemeProposal } from '../api.ts';

import { DESIGN_FIELDS, type DesignField, type ThemeDesign } from '../design.ts';

// Miroir de THEME_COLORS_MAX et IMPORT_IMAGES_MAX (server/index.mjs) : le serveur reste la référence.
export const COLORS_MAX = 6;
export const IMAGES_MAX = 6;
const FALLBACK_COLOR = '#888888';
export const IMPORT_ACCEPT = 'image/png,image/jpeg,image/webp,application/pdf,.pptx';

const FIELD_KEYS = Object.keys(DESIGN_FIELDS) as DesignField[];

export function isImportable(file: File): boolean {
  const name = file.name.toLowerCase();
  return IMPORT_ACCEPT.split(',').some((t) => (t.startsWith('.') ? name.endsWith(t) : file.type === t));
}

// Analyse les fichiers importés et renvoie la proposition du serveur (sans rien enregistrer).
export async function analyseThemeFiles(jobId: string, files: File[]): Promise<ThemeProposal> {
  // Chargé à la demande : pdf.js ne pèse pas dans le bundle initial.
  const { prepareThemeImport } = await import('../themeImport.ts');
  const prepared = await prepareThemeImport(files);
  if (prepared.images.length > IMAGES_MAX) {
    throw new Error(`Trop de pages ou d’images : ${IMAGES_MAX} maximum au total.`);
  }
  if (!prepared.images.length && !prepared.hints.length) throw new Error('Aucune donnée exploitable dans ces fichiers.');
  const { proposal } = await importTheme(jobId, prepared.images, prepared.hints);
  return proposal;
}

function cleanDesign(design: ThemeDesign): ThemeDesign | undefined {
  const kept = Object.fromEntries(Object.entries(design).filter(([, v]) => v)) as ThemeDesign;
  return Object.keys(kept).length ? kept : undefined;
}

// Formulaire du thème : enregistre seulement si quelque chose a changé, puis délègue la suite à onSubmitted.
export function ThemeForm({
  jobId,
  theme,
  submitLabel,
  onSubmitted,
  onSave,
  onCancel,
  withImport = true,
}: {
  jobId: string;
  theme: Theme;
  submitLabel: string;
  onSubmitted?: (changed: boolean) => void | Promise<void>;
  // Remplace l'enregistrement direct : le thème n'existe pas encore côté serveur.
  onSave?: (changes: ThemeChanges) => Promise<void>;
  onCancel?: () => void;
  // Bloc d'import de design (fichiers → proposition) ; masqué quand le thème est saisi à la main.
  withImport?: boolean;
}) {
  const [nom, setNom] = useState(theme.nom);
  const [ambiance, setAmbiance] = useState(theme.ambiance);
  const [couleurs, setCouleurs] = useState<string[]>(theme.couleurs);
  const [design, setDesign] = useState<ThemeDesign>(theme.design ?? {});
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [proposal, setProposal] = useState<ThemeProposal | null>(null);
  const [replaceColors, setReplaceColors] = useState(true);
  const [busy, setBusy] = useState<'import' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);

  function applyProposal() {
    if (!proposal) return;
    if (proposal.nom) setNom(proposal.nom);
    if (proposal.ambiance) setAmbiance(proposal.ambiance);
    if (replaceColors && proposal.couleurs?.length) setCouleurs(proposal.couleurs.slice(0, COLORS_MAX));
    if (proposal.design) setDesign({ ...design, ...proposal.design });
    setProposal(null);
  }

  function addFiles(list: FileList | File[]) {
    const all = Array.from(list);
    const ok = all.filter(isImportable);
    setFiles(ok);
    setProposal(null);
    setError(ok.length < all.length ? 'Certains fichiers ne sont pas acceptés (PNG, JPEG, WebP, PDF, PPTX).' : null);
  }

  async function analyse() {
    setBusy('import');
    setError(null);
    try {
      setProposal(await analyseThemeFiles(jobId, files));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setBusy('save');
    setError(null);
    const changes: ThemeChanges = {
      nom: nom.trim(),
      ambiance: ambiance.trim(),
      couleurs,
      design: cleanDesign(design) ?? null,
    };
    const before: ThemeChanges = { nom: theme.nom, ambiance: theme.ambiance, couleurs: theme.couleurs, design: theme.design ?? null };
    const changed = JSON.stringify(before) !== JSON.stringify(changes);
    try {
      if (onSave) {
        await onSave(changes);
      } else {
        if (changed) await updateTheme(jobId, changes);
        await onSubmitted?.(changed);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const canSave = !busy && nom.trim() !== '' && ambiance.trim() !== '' && couleurs.length > 0;

  return (
    <div className="theme-form">
      {error && <p className="alert" role="alert">{error}</p>}

      <label className="field">
        <span>Nom</span>
        <input value={nom} maxLength={80} onChange={(e) => setNom(e.target.value)} />
      </label>
      <label className="field">
        <span>Ambiance</span>
        <input value={ambiance} maxLength={300} onChange={(e) => setAmbiance(e.target.value)} />
      </label>

      <fieldset className="theme-colors">
        <legend>Couleurs ({couleurs.length}/{COLORS_MAX})</legend>
        <div className="theme-colors-row">
          {couleurs.map((c, i) => (
            <span key={i} className="theme-swatch">
              <input
                type="color"
                aria-label={`Couleur ${i + 1}`}
                value={c}
                onChange={(e) => setCouleurs(couleurs.map((x, j) => (j === i ? e.target.value : x)))}
              />
              <button
                type="button"
                className="secondary"
                aria-label={`Retirer la couleur ${i + 1}`}
                disabled={couleurs.length <= 1}
                onClick={() => setCouleurs(couleurs.filter((_, j) => j !== i))}
              >
                ×
              </button>
            </span>
          ))}
          {couleurs.length < COLORS_MAX && (
            <button type="button" className="secondary" onClick={() => setCouleurs([...couleurs, FALLBACK_COLOR])}>
              Ajouter une couleur
            </button>
          )}
        </div>
      </fieldset>

      {FIELD_KEYS.map((key) => {
        const field = DESIGN_FIELDS[key];
        const current = design[key] ?? '';
        return (
          <fieldset key={key} className="theme-segments">
            <legend>{field.label}</legend>
            <div className="segmented" role="radiogroup" aria-label={field.label}>
              {[['', 'Aucun'], ...Object.entries(field.options)].map(([value, label]) => (
                <label key={value || 'none'} className={current === value ? 'is-selected' : ''}>
                  <input
                    type="radio"
                    name={`design-${key}`}
                    value={value}
                    checked={current === value}
                    onChange={() => setDesign({ ...design, [key]: value || undefined })}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}

      {withImport && (
      <section className="theme-import">
        <h4>Importer un design</h4>
        <p className="muted small">
          Images (PNG, JPEG, WebP), PDF (3 premières pages) ou PPTX (miniature de la 1re diapositive et couleurs du thème).
        </p>
        <div
          className={`theme-dropzone${dragging ? ' is-dragging' : ''}`}
          role="button"
          tabIndex={busy !== null ? -1 : 0}
          aria-disabled={busy !== null}
          aria-label="Zone d’import : glissez vos fichiers ici ou cliquez pour choisir"
          onClick={() => busy === null && fileInput.current?.click()}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && busy === null) {
              e.preventDefault();
              fileInput.current?.click();
            }
          }}
          onDragOver={(e) => {
            if (busy !== null) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (busy === null) addFiles(e.dataTransfer.files);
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
            disabled={busy !== null}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              addFiles(e.target.files ?? []);
              e.target.value = '';
            }}
          />
        </div>
        <div className="modal-actions">
          <button type="button" className="secondary" disabled={!files.length || busy !== null} onClick={() => void analyse()}>
            {busy === 'import' ? 'Analyse…' : 'Analyser'}
          </button>
        </div>

        {proposal && (
          <div className="theme-proposal">
            <p>Proposition : <strong>{proposal.nom ?? '—'}</strong> {proposal.ambiance && <span>· {proposal.ambiance}</span>}</p>
            {proposal.couleurs?.length ? (
              <div className="theme-colors-row">
                {proposal.couleurs.map((c) => (
                  <i key={c} className="theme-chip" style={{ background: c }} title={c} />
                ))}
              </div>
            ) : null}
            <label className="check">
              <input type="checkbox" checked={replaceColors} onChange={(e) => setReplaceColors(e.target.checked)} />
              Remplacer les couleurs actuelles par celles de la proposition
            </label>
            <div className="modal-actions">
              <button type="button" className="secondary" onClick={() => setProposal(null)}>Ignorer</button>
              <button type="button" onClick={applyProposal}>Appliquer au formulaire</button>
            </div>
          </div>
        )}
      </section>
      )}

      <div className="modal-actions">
        {onCancel && (
          <button type="button" className="secondary" onClick={onCancel} disabled={busy !== null}>
            Annuler
          </button>
        )}
        <button type="button" disabled={!canSave} onClick={() => void save()}>
          {busy === 'save' ? 'Enregistrement…' : submitLabel}
        </button>
      </div>
    </div>
  );
}
