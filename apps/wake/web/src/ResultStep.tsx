import { useEffect, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Download04Icon, PackageIcon, RotateLeft01Icon } from '@hugeicons/core-free-icons';
import { downloadPackageUrl, downloadWebpUrl, fetchJob, sourceUrl, startPackage, webpUrl, type PackageState } from './api';
import { BeforeAfter } from './BeforeAfter';
import StarBorder from './bits/StarBorder';
import { PaneHead } from './PaneHead';

const PACKAGE_POLL_MS = 500;

interface Props {
  jobId: string;
  styleName: string | null;
  onRestart: () => void;
}

export function ResultStep({ jobId, styleName, onRestart }: Props) {
  const [pkg, setPkg] = useState<PackageState | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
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

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (modalOpen && !d.open) d.showModal();
    if (!modalOpen && d.open) d.close();
  }, [modalOpen]);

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
    <section className="pane">
      <PaneHead title="Votre photo est réveillée">
        {styleName ? `Style : ${styleName}.` : 'Sans style.'} Faites glisser le curseur pour comparer avant et après.
      </PaneHead>
      <div className="screen">
        <BeforeAfter sourceSrc={sourceUrl(jobId)} animatedSrc={webpUrl(jobId)} />
      </div>
      <div className="actions">
        <button type="button" className="btn btn-ghost spacer" onClick={onRestart}>
          <HugeiconsIcon icon={RotateLeft01Icon} />
          Nouvelle création
        </button>
        <button type="button" className="btn" onClick={generer}>
          <HugeiconsIcon icon={PackageIcon} />
          Package WebP + MP4
        </button>
        <StarBorder
          as="a"
          href={downloadWebpUrl(jobId)}
          download
          className="btn btn-primary"
          color="#fff1d6"
          backgroundColor="#ffb547"
          textColor="#1c1206"
          borderColor="rgba(255,181,71,0.6)"
          radius={10}
          stars={2}
          sparkle
        >
          <HugeiconsIcon icon={Download04Icon} />
          Télécharger le WebP
        </StarBorder>
      </div>

      <dialog
        ref={dialog}
        className="dialog"
        aria-labelledby="package-title"
        onCancel={(e) => {
          e.preventDefault();
          fermer();
        }}
      >
        <h2 id="package-title">Création du package</h2>
        <p>Le WebP animé et la vidéo MP4 sont rassemblés dans une archive ZIP.</p>
        {pkg?.status === 'error' ? (
          <p className="alert" role="alert">
            {pkg.error}
          </p>
        ) : pkg?.status === 'done' ? (
          <div className="actions">
            <a className="btn btn-primary" href={downloadPackageUrl(jobId)} download>
              <HugeiconsIcon icon={Download04Icon} />
              Télécharger le package (ZIP)
            </a>
          </div>
        ) : (
          <>
            <div className="meter" role="progressbar" aria-label="Progression du package" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pkg?.progress ?? 0}>
              <i style={{ width: `${pkg?.progress ?? 0}%` }} />
            </div>
            <p role="status">{pkg?.step || 'Préparation du package…'}</p>
          </>
        )}
        {!running && (
          <div className="actions">
            <button type="button" className="btn btn-ghost" onClick={fermer}>
              Fermer
            </button>
          </div>
        )}
      </dialog>
    </section>
  );
}
