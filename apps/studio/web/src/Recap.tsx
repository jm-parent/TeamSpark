import { useState } from 'react';
import { withBase } from './base';
import Confetti from './Confetti';
import { duration } from './format';
import { unlock } from './achievementsStore';
import Journal from './Journal';
import Ticker from './Ticker';
import type { FileInfo, JobView } from './types';
import { Button } from '@sparks/ui/Button';

const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);

export default function Recap({ job, onReset }: { job: JobView; onReset: () => void }) {
  const r = job.result!;
  const [copied, setCopied] = useState(false);
  const url = (name: string) => withBase(`/api/jobs/${job.id}/files/${name.split('/').map(encodeURIComponent).join('/')}`);
  const logo = r.files.find((f) => f.kind === 'logo');
  const video = r.files.find((f) => f.kind === 'video');
  const images = r.files.filter((f) => f.kind === 'image');
  const row = (f: FileInfo | { name: string; size: number }, name = f.name) => (
    <li key={name}>
      <a href={`${url(name)}?download=1`} onClick={() => unlock('download')}>{f.name}</a> <span>{size(f.size)}</span>
    </li>
  );

  return (
    <section className="job recap">
      {!r.partial && <Confetti />}
      <div className="recap-head">
        <h1>
          « <em className="plain">{job.title}</em> » {r.partial ? <>: génération <em>incomplète</em></> : <>est <em>prêt</em></>}
        </h1>
        <span className="tag">
          {r.partial ? 'Traitement interrompu : résultat partiel' : 'Traitement terminé avec succès'} · durée totale {duration(job.durationMs)}
        </span>
      </div>
      {r.partial && job.error && <p className="error" role="alert">{job.error}</p>}

      <div className="panel banner">
        {logo && <img className="logo" src={url(logo.name)} alt="Logo" />}
        <p>
          Le dossier <code>{r.slug}/</code> du zip se copie tel quel dans <code>projects/</code> de TeamSpark. Les bonus sont dans <code>extras/</code>.
          {r.omitted.length > 0 && <> Champs omis faute d'information : {r.omitted.join(', ')}.</>}
        </p>
        <a className="btn" href={withBase(`/api/jobs/${job.id}/zip`)} onClick={() => unlock('download')}>Télécharger le .zip</a>
      </div>

      {job.usage && (
        <div className="panel usage-panel">
          <h2>Consommation IA de la génération</h2>
          <dl className="usage-grid">
            <div>
              <dt>Tokens</dt>
              <dd>
                {job.usage.tokensComplete
                  ? <Ticker value={job.usage.totalTokens} format={(n) => n.toLocaleString('fr-FR')} />
                  : job.usage.totalTokens > 0
                    ? `≥ ${job.usage.totalTokens.toLocaleString('fr-FR')} (partiel)`
                    : 'Partiel / indisponible'}
              </dd>
              <small>
                Entrée {job.usage.inputTokens.toLocaleString('fr-FR')} · sortie {job.usage.outputTokens.toLocaleString('fr-FR')}
              </small>
            </div>
            <div>
              <dt>AIU Copilot</dt>
              <dd>
                {job.usage.aiu.value === null
                  ? 'Non communiqué'
                  : `${job.usage.aiu.value.toLocaleString('fr-FR', { maximumFractionDigits: 6 })} AIU${job.usage.aiu.complete ? '' : ' (partiel)'}`}
              </dd>
            </div>
            <div>
              <dt>Équivalent API estimé</dt>
              <dd>
                {job.usage.apiEstimate.eur === null
                  ? 'Indisponible'
                  : `${new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(job.usage.apiEstimate.eur)}${job.usage.apiEstimate.complete ? '' : ' (sous-total partiel)'}`}
              </dd>
            </div>
          </dl>
          <p className="usage-note">
            Équivalent API indicatif, tarifs standard hors cache et paliers de contexte vérifiés le 04/10/2026, conversion fixe de 0,89 € par USD. Ce n’est pas le montant facturé par Copilot.{' '}
            <a href="https://www.layer3labs.io/ai-model-pricing" target="_blank" rel="noreferrer">Tarifs de référence</a>
          </p>
          {!job.usage.apiEstimate.complete && job.usage.apiEstimate.missingModels.length > 0 && (
            <p className="usage-note">Estimation incomplète pour : {job.usage.apiEstimate.missingModels.join(', ')}</p>
          )}
        </div>
      )}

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
          <Journal log={job.log} open={r.warnings.length > 0 || !!r.partial} />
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
          <Button onClick={() => (location.hash = `#/edit/${job.id}`)}>Modifier et relancer</Button>
          <Button appearance="ghost" onClick={onReset}>Nouvelle génération</Button>
        </div>
      </div>
    </section>
  );
}
