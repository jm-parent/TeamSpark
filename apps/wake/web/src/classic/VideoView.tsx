import { useState } from 'react';
import { downloadMp4Url, mp4Url, VIDEO_APPROACHES, type VideoApproach } from '../api';
import { useVideoJob, VIDEO_MAX_BYTES } from '../useVideoJob';
import { ProgressStep } from './ProgressStep';

const taille = (octets: number) => `${(octets / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
const estMp4 = (file: File) => file.type === 'video/mp4' || file.name.toLowerCase().endsWith('.mp4');

export function VideoView() {
  const { job, phase, error, setError, busy, lancer, recommencer } = useVideoJob();
  const [file, setFile] = useState<File | null>(null);
  const [approach, setApproach] = useState<VideoApproach>('hybride');
  const [prompt, setPrompt] = useState('');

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
      <section className="step">
        <h2>Votre vidéo est maxxée</h2>
        <p className="hint">Approche : {approche}. Le son est celui de la vidéo d’origine.</p>
        <video className="result-video" controls src={mp4Url(job.id)} aria-label="Vidéo maxxée" />
        <div className="actions">
          <button type="button" onClick={recommencer}>
            Nouvelle vidéo
          </button>
          <a className="primary" href={downloadMp4Url(job.id)} download>
            Télécharger le MP4
          </a>
        </div>
      </section>
    );
  }

  return (
    <section className="step">
      <h2>Maxxez une vidéo</h2>
      <label className="dropzone">
        {file ? <span>{file.name} · {taille(file.size)} · MP4</span> : <span>Glissez une vidéo MP4 ici ou cliquez pour parcourir</span>}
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
      <p className="hint">MP4 de 240 secondes au plus, 500 Mo au maximum. Le son d’origine est conservé à l’identique.</p>

      <fieldset className="approach-list">
        <legend>Approche</legend>
        {VIDEO_APPROACHES.map((a) => (
          <label key={a.id} className="approach">
            <input type="radio" name="approche-video" value={a.id} checked={approach === a.id} onChange={() => setApproach(a.id)} />
            <span>
              <strong>{a.title}</strong>
              <em>{a.description}</em>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="prompt-field">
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
        <button type="button" className="primary" disabled={!file || busy} onClick={() => file && lancer(file, approach, prompt)}>
          {busy ? 'Envoi en cours…' : 'Maxxer cette vidéo'}
        </button>
      </div>
    </section>
  );
}
