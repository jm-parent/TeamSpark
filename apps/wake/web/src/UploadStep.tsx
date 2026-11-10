import { useEffect, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ImageUpload01Icon } from '@hugeicons/core-free-icons';
import ElectricBorder from './bits/ElectricBorder';
import TiltedCard from './bits/TiltedCard';
import { PaneHead } from './PaneHead';

interface Props {
  file: File | null;
  onFile: (file: File) => void;
  onValider: () => void;
}

const ACCEPT = 'image/jpeg,image/png,image/webp';
const taille = (octets: number) => `${(octets / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;

export function UploadStep({ file, onFile, onValider }: Props) {
  const [preview, setPreview] = useState<string | null>(null);
  const [over, setOver] = useState(false);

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
    <section className="pane">
      <PaneHead title="Choisissez une image">JPEG, PNG ou WebP, 15 Mo maximum. Le sujet principal bien net donne la meilleure animation.</PaneHead>
      <ElectricBorder
        className="drop-wrap"
        color="#ffb547"
        speed={0.6}
        chaos={0.35}
        thickness={1.5}
        glow={0.5}
        flicker={0.3}
        borderRadius={16}
        active={!file || over}
      >
        <label
          className="dropzone"
          data-over={over || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const dropped = e.dataTransfer.files[0];
            if (dropped) onFile(dropped);
          }}
        >
          {preview && file ? (
            <span className="drop-preview">
              <TiltedCard
                imageSrc={preview}
                altText="Aperçu de l’image choisie"
                containerWidth="260px"
                containerHeight="220px"
                imageWidth="260px"
                imageHeight="220px"
                rotateAmplitude={10}
                scaleOnHover={1.04}
                showTooltip={false}
                trackWindow
                radius={12}
                glare={0.25}
                glareColor="#ffb547"
              />
              <span className="drop-meta">
                <strong>{file.name}</strong>
                <span>{taille(file.size)} · {file.type.replace('image/', '').toUpperCase()}</span>
                <em>Cliquez ou déposez une autre image pour la remplacer.</em>
              </span>
            </span>
          ) : (
            <span className="drop-empty">
              <HugeiconsIcon icon={ImageUpload01Icon} strokeWidth={1.5} />
              <strong>Déposez votre image ici</strong>
              <span>ou cliquez pour parcourir vos fichiers</span>
            </span>
          )}
          <input
            type="file"
            accept={ACCEPT}
            aria-label="Choisir une image"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              if (picked) onFile(picked);
            }}
          />
        </label>
      </ElectricBorder>
      <div className="actions">
        <button type="button" className="btn btn-primary" disabled={!file} onClick={onValider}>
          Valider l’image
        </button>
      </div>
    </section>
  );
}
