import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Download04Icon, RotateLeft01Icon } from '@hugeicons/core-free-icons';
import { downloadMp4Url, mp4Url, VIDEO_APPROACHES, type VideoApproach } from './api';
import { ProgressStep } from './ProgressStep';
import { PaneHead } from './PaneHead';
import { useVideoJob, VIDEO_MAX_BYTES } from './useVideoJob';

const taille = (octets: number) => `${(octets / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
const estMp4 = (file: File) => file.type === 'video/mp4' || file.name.toLowerCase().endsWith('.mp4');

export function VideoView() {
  const { job, phase, error, setError, busy, lancer, recommencer } = useVideoJob();
  const [file, setFile] = useState<File | null>(null);
  const [approach, setApproach] = useState<VideoApproach>('hybride');
  const [prompt, setPrompt] = useState('');
  const [over, setOver] = useState(false);

  const choisir = (picked: File) => {
    if (!estMp4(picked)) {
      setFile(null);
      setError('Format non pris en charge (MP4 uniquement).');
      return;
    }
    if (picked.size > VIDEO_MAX_BYTES) {
      setFile(null);
      setError('Vidéo trop lourde (500 Mo maximum).');
      return;
    }
    setError(null);
    setFile(picked);
  };

  if (phase === 'progress' && job) {
    return <ProgressStep job={job} onRetry={recommencer} />;
  }

  if (phase === 'result' && job) {
    const approche = VIDEO_APPROACHES.find((a) => a.id === job.approach)?.title ?? '';
    return (
      <section className="pane">
        <PaneHead title="Votre vidéo est maxxée">
          Approche : {approche}. Le son est celui de la vidéo d’origine, et les nouvelles animations sont calées dessus.
        </PaneHead>
        <div className="screen">
          <video className="result-video" controls src={mp4Url(job.id)} aria-label="Vidéo maxxée" />
        </div>
        <div className="actions">
          <button type="button" className="btn btn-ghost spacer" onClick={recommencer}>
            <HugeiconsIcon icon={RotateLeft01Icon} />
            Nouvelle vidéo
          </button>
          <a className="btn btn-primary" href={downloadMp4Url(job.id)} download>
            <HugeiconsIcon icon={Download04Icon} />
            Télécharger le MP4
          </a>
        </div>
      </section>
    );
  }

  return (
    <section className="pane">
      <PaneHead title="Maxxez une vidéo">
        MP4 de 240 secondes au plus, 500 Mo au maximum. Le son d’origine est conservé à l’identique.
      </PaneHead>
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
          if (dropped) choisir(dropped);
        }}
      >
        {file ? (
          <span className="drop-meta">
            <strong>{file.name}</strong>
            <span>{taille(file.size)} · MP4</span>
            <em>Cliquez ou déposez une autre vidéo pour la remplacer.</em>
          </span>
        ) : (
          <span className="drop-empty">
            <strong>Déposez votre vidéo ici</strong>
            <span>ou cliquez pour parcourir vos fichiers</span>
          </span>
        )}
        <input
          type="file"
          accept="video/mp4,.mp4"
          aria-label="Choisir une vidéo MP4"
          onChange={(e) => {
            const picked = e.target.files?.[0];
            if (picked) choisir(picked);
          }}
        />
      </label>

      <fieldset className="approach-list">
        <legend>Approche</legend>
        {VIDEO_APPROACHES.map((a) => (
          <label key={a.id} className="approach" data-selected={approach === a.id || undefined}>
            <input type="radio" name="approche-video" value={a.id} checked={approach === a.id} onChange={() => setApproach(a.id)} />
            <span>
              <strong>{a.title}</strong>
              <em>{a.description}</em>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="field">
        <label htmlFor="video-consigne">Consigne (facultative)</label>
        <textarea
          id="video-consigne"
          rows={3}
          maxLength={1500}
          placeholder="Ex. : un rythme plus vif, titres courts sur les moments forts"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <div className="actions">
        <button type="button" className="btn btn-primary" disabled={!file || busy} onClick={() => file && lancer(file, approach, prompt)}>
          {busy ? 'Envoi en cours…' : 'Maxxer cette vidéo'}
        </button>
      </div>
    </section>
  );
}
