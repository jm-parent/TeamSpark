import type { FileInfo, JobView } from './types';

const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);

export default function Recap({ job, onReset }: { job: JobView; onReset: () => void }) {
  const r = job.result!;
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
    <section className="card">
      <h2>« {job.title} » est prêt</h2>
      <a className="btn" href={`/api/jobs/${job.id}/zip`}>Télécharger le .zip</a>
      <p className="hint">
        Le dossier <code>{r.slug}/</code> du zip se copie tel quel dans <code>projects/</code> de TeamSpark. Les bonus sont dans <code>extras/</code>.
      </p>

      {r.warnings.map((w) => (
        <p key={w} className="warn">⚠ {w}</p>
      ))}
      {r.omitted.length > 0 && <p className="hint">Champs omis faute d'information : {r.omitted.join(', ')}.</p>}
      {r.warnings.length > 0 && job.log.length > 0 && (
        <details open>
          <summary>Journal de génération</summary>
          <pre className="log">{job.log.join('\n')}</pre>
        </details>
      )}

      {video && <video controls src={url(video.name)} className="video" />}
      {logo && <img className="logo" src={url(logo.name)} alt="Logo" />}
      {images.length > 0 && (
        <div className="gallery">
          {images.map((f) => <img key={f.name} src={url(f.name)} alt={f.name} />)}
        </div>
      )}

      <h3>project.md</h3>
      <pre className="md">{r.projectMd}</pre>

      {r.shareCopy && (
        <>
          <h3>Texte de partage</h3>
          <pre className="md">{r.shareCopy}</pre>
        </>
      )}

      <h3>Fichiers</h3>
      <ul className="files">
        {r.files.map((f) => row(f))}
        {r.extras.map((x) => row(x, `extras/${x.name}`))}
      </ul>
      <button className="btn ghost" onClick={onReset}>Nouvelle génération</button>
    </section>
  );
}
