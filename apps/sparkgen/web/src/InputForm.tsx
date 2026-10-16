import { useState, type FormEvent } from 'react';
import { createInputs, errorMessage } from './api.ts';

const ACCEPT = '.pptx,.docx,.png,.jpg,.jpeg,.webp';
const INSTRUCTION_MAX = 2000;

export function InputForm({ onCreated }: { onCreated: (jobId: string) => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = !busy && (files.length > 0 || instruction.trim() !== '');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const { id } = await createInputs(files, instruction.trim());
      onCreated(id);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <form className="panel" onSubmit={submit}>
      <h2>Nouvelle présentation</h2>
      <label>
        Fichiers source (PowerPoint, Word, images)
        <input
          type="file"
          multiple
          accept={ACCEPT}
          onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
          disabled={busy}
        />
      </label>
      {files.length > 0 && (
        <ul className="muted">
          {files.map((f) => (
            <li key={f.name + f.size}>{f.name}</li>
          ))}
        </ul>
      )}
      <label>
        Instruction (facultatif)
        <textarea
          value={instruction}
          maxLength={INSTRUCTION_MAX}
          rows={4}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder="Ex. : vidéo de 90 secondes pour une équipe commerciale"
          disabled={busy}
        />
      </label>
      {error && <p className="alert" role="alert">{error}</p>}
      <div className="actions">
        <button type="submit" disabled={!canSubmit}>
          {busy ? 'Envoi…' : 'Générer le storyboard'}
        </button>
      </div>
    </form>
  );
}
