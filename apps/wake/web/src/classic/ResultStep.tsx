import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@sparks/ui/Button';
import { Dialog } from '@sparks/ui/Dialog';
import { downloadPackageUrl, downloadWebpUrl, fetchJob, sourceUrl, startPackage, webpUrl, type PackageState } from '../api';
import { BeforeAfter } from '../BeforeAfter';

const PACKAGE_POLL_MS = 500;

function Icone({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

const IconeTelechargement = () => (
  <Icone>
    <path d="M12 3v12" />
    <path d="m7 10 5 5 5-5" />
    <path d="M5 21h14" />
  </Icone>
);

const IconePackage = () => (
  <Icone>
    <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" />
    <path d="m3 8 9 5 9-5" />
    <path d="M12 13v8" />
  </Icone>
);

interface Props {
  jobId: string;
  styleName: string | null;
  onRestart: () => void;
}

export function ResultStep({ jobId, styleName, onRestart }: Props) {
  const [pkg, setPkg] = useState<PackageState | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const running = pkg?.status === 'running';

  useEffect(() => {
    fetchJob(jobId)
      .then((job) => setPkg(job.package))
      .catch(() => {});
  }, [jobId]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => {
      fetchJob(jobId)
        .then((job) => setPkg(job.package))
        .catch(() => {});
    }, PACKAGE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [jobId, running]);

  const fermer = () => {
    if (!running) setModalOpen(false);
  };

  const generer = async () => {
    setModalOpen(true);
    if (pkg?.status === 'running' || pkg?.status === 'done') return;
    try {
      setPkg((await startPackage(jobId)).package);
    } catch (e) {
      setPkg({ status: 'error', progress: 0, step: '', error: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <section className="step">
      <h2>5. Résultat</h2>
      <p className="hint">
        {styleName ? `Style : ${styleName}.` : 'Sans style.'} Faites glisser le curseur pour comparer avant et après.
      </p>
      <BeforeAfter sourceSrc={sourceUrl(jobId)} animatedSrc={webpUrl(jobId)} />
      <div className="actions">
        <a className="button primary icon-button" href={downloadWebpUrl(jobId)} download>
          <IconeTelechargement />
          Télécharger le WebP
        </a>
        <Button className="icon-button" appearance="secondary" iconLeft={<IconePackage />} onClick={generer}>
          Créer le package (WebP + MP4)
        </Button>
        <button type="button" onClick={onRestart}>
          Nouvelle création
        </button>
      </div>
      <Dialog
        open={modalOpen}
        title="Création du package"
        description="Le WebP animé et la vidéo MP4 sont rassemblés dans une archive ZIP."
        dismissible={!running}
        onOpenChange={(ouvert) => {
          if (!ouvert) fermer();
        }}
        footer={
          !running && (
            <Button appearance="secondary" onClick={fermer}>
              Fermer
            </Button>
          )
        }
      >
        {pkg?.status === 'error' ? (
          <p className="alert" role="alert">
            {pkg.error}
          </p>
        ) : pkg?.status === 'done' ? (
          <>
            <p>Le package est prêt.</p>
            <a className="button primary icon-button" href={downloadPackageUrl(jobId)} download>
              <IconeTelechargement />
              Télécharger le package (ZIP)
            </a>
          </>
        ) : (
          <>
            <div className="meter" role="progressbar" aria-label="Progression du package" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pkg?.progress ?? 0}>
              <i style={{ width: `${pkg?.progress ?? 0}%` }} />
            </div>
            <p className="hint">{pkg?.step || 'Préparation du package…'}</p>
          </>
        )}
      </Dialog>
    </section>
  );
}

