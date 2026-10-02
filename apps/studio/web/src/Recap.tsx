import { useState } from 'react';
import Journal from './Journal';
import type { FileInfo, JobView } from './types';

const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);

export default function Recap({ job, onReset }: { job: JobView; onReset: () => void }) {
  const r = job.result!;
  const [copied, setCopied] = useState(false);
  const url = (name: string) => `/api/jobs/${job.id}/files/${name.split('/').map(encodeURIComponent).join('/')}`;
  const logo = r.files.find((f) => f.kind === 'logo');
  const video = r.files.find((f) => f.kind === 'video');
  const images = r.files.filter((f) => f.kind === 'image');
  const row = (f: FileInfo | { name: string; size: number }, name = f.name) => (
    <li key={name}>
      <a href={`${url(name)}?download=1`}>{f.name}</a> <span>{size(f.size)}</span>
    </li>
  );

  return (
    <section className="job recap">
      <div className="recap-head">
        <h1>
          « <em className="plain">{job.title}</em> » est <em>prêt</em>
        </h1>
        <span className="tag">Traitement terminé avec succès</span>
      </div>

      <div className="panel banner">
        {logo && <img className="logo" src={url(logo.name)} alt="Logo" />}
        <p>
          Le dossier <code>{r.slug}/</code> du zip se copie tel quel dans <code>projects/</code> de TeamSpark. Les bonus sont dans <code>extras/</code>.
          {r.omitted.length > 0 && <> Champs omis faute d'information : {r.omitted.join(', ')}.</>}
        </p>
        <a className="btn" href={`/api/jobs/${job.id}/zip`}>Télécharger le .zip</a>
      </div>

      {r.warnings.map((w) => (
        <p key={w} className="warn">⚠ {w}</p>
      ))}

      <div className="recap-grid">
        <div className="stack">
          {video && (
            <div className="panel">
              <h2>{video.name}</h2>
              <video controls src={url(video.name)} className="video" />
            </div>
          )}
          {images.length > 0 && (
            <div className="gallery">
              {images.map((f) => <img key={f.name} src={url(f.name)} alt={f.name} />)}
            </div>
          )}
          <Journal log={job.log} open={r.warnings.length > 0} />
        </div>

        <div className="stack">
          <div className="panel">
            <h2>
              project.md
              <button className="link" onClick={() => navigator.clipboard.writeText(r.projectMd).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}>
                {copied ? 'Copié' : 'Copier'}
              </button>
            </h2>
            <pre className="md">{r.projectMd}</pre>
          </div>

          {r.shareCopy && (
            <div className="panel">
              <h2>Texte de partage</h2>
              <pre className="md">{r.shareCopy}</pre>
            </div>
          )}

          <div className="panel">
            <h2>Fichiers générés</h2>
            <ul className="files">
              {r.files.map((f) => row(f))}
              {r.extras.map((x) => row(x, `extras/${x.name}`))}
            </ul>
          </div>
          <button className="btn ghost" onClick={onReset}>Nouvelle génération</button>
        </div>
      </div>
    </section>
  );
}
