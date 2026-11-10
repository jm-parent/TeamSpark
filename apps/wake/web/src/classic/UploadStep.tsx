import { useEffect, useState } from 'react';

interface Props {
  file: File | null;
  onFile: (file: File) => void;
  onValider: () => void;
}

const ACCEPT = 'image/jpeg,image/png,image/webp';

export function UploadStep({ file, onFile, onValider }: Props) {
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <section className="step">
      <h2>1. Choisissez une image</h2>
      <label
        className="dropzone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const dropped = e.dataTransfer.files[0];
          if (dropped) onFile(dropped);
        }}
      >
        {preview ? <img src={preview} alt="Aperçu de l’image choisie" /> : <span>Glissez une image ici ou cliquez pour parcourir</span>}
        <input
          type="file"
          accept={ACCEPT}
          onChange={(e) => {
            const picked = e.target.files?.[0];
            if (picked) onFile(picked);
          }}
        />
      </label>
      <p className="hint">JPEG, PNG ou WebP, 15 Mo maximum.</p>
      <div className="actions">
        <button type="button" className="primary" disabled={!file} onClick={onValider}>
          Valider
        </button>
      </div>
    </section>
  );
}

