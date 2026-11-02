import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { errorMessage, regenerateMockups, type Theme } from '../api.ts';
import { ThemeForm } from './ThemeForm.tsx';
import { Button } from '@sparks/ui/Button';

export function ThemeDialog({
  jobId,
  theme,
  disabled,
  hasMockups,
  onChanged,
}: {
  jobId: string;
  theme: Theme;
  disabled: boolean;
  hasMockups: boolean;
  onChanged: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Incrémenté à chaque ouverture : le formulaire repart du thème courant.
  const [formKey, setFormKey] = useState(0);
  // Après un enregistrement qui change le thème : proposer de régénérer les maquettes.
  const [confirmRegen, setConfirmRegen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function open() {
    setFormKey((k) => k + 1);
    setConfirmRegen(false);
    setError(null);
    dialogRef.current?.showModal();
  }

  function close() {
    dialogRef.current?.close();
  }

  function handleSubmitted(changed: boolean) {
    if (changed) onChanged();
    if (hasMockups && changed) setConfirmRegen(true);
    else close();
  }

  async function regenerateAll() {
    setBusy(true);
    setError(null);
    try {
      await regenerateMockups(jobId);
      close();
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="theme-trigger"
        aria-label="Modifier le thème"
        title={disabled ? 'Thème figé' : 'Modifier le thème'}
        disabled={disabled}
        onClick={open}
      >
        Thème
        {theme.couleurs.slice(0, 3).map((c) => (
          <i key={c} className="theme-trigger-chip" style={{ background: c }} />
        ))}
      </button>

      {createPortal(
      <dialog ref={dialogRef} className="modal theme-modal" aria-labelledby="theme-title" onClose={() => setConfirmRegen(false)}>
        <h3 id="theme-title">Thème et design</h3>
        <p className="muted small">Ces réglages guident la génération de toutes les vidéos.</p>

        {confirmRegen ? (
          <>
            {error && <p className="alert" role="alert">{error}</p>}
            <div className="theme-proposal">
              <p>Thème enregistré. Régénérer les maquettes avec ce thème ?</p>
              <p className="muted small">Les maquettes actuelles restent affichées jusqu’au remplacement de chacune.</p>
              <div className="modal-actions">
                <Button appearance="secondary" onClick={close} disabled={busy}>
                  Garder les maquettes
                </Button>
                <Button disabled={busy} onClick={() => void regenerateAll()}>
                  {busy ? 'Lancement…' : 'Régénérer les maquettes'}
                </Button>
              </div>
            </div>
          </>
        ) : (
          <ThemeForm
            key={formKey}
            jobId={jobId}
            theme={theme}
            submitLabel="Enregistrer"
            onSubmitted={handleSubmitted}
            onCancel={close}
          />
        )}
      </dialog>,
      document.body,
      )}
    </>
  );
}
