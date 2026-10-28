import { useEffect, useState } from 'react';
import { createBrowserRouter, Navigate, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import { getHistory, getJob, type HistoryItem } from './api.ts';
import { AppShell, type ShellContext } from './AppShell.tsx';
import { cheminJob, ecranDuJob, newSessionId, type EcranJob } from './paths.ts';
import { ScriptScreen } from './screens/ScriptScreen.tsx';
import { StoryboardScreen } from './screens/StoryboardScreen.tsx';
import { VideoScreen } from './screens/VideoScreen.tsx';
import { HistoryScreen } from './screens/HistoryScreen.tsx';
import { AdminStatsScreen } from './screens/AdminStatsScreen.tsx';
import { AccessRequestsScreen } from './screens/AccessRequestsScreen.tsx';

const useShell = () => useOutletContext<ShellContext>();

function ScriptRoute() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { script, setScript, sessionId, setSessionId, openItem, startDemo } = useShell();
  const [activeJob, setActiveJob] = useState<HistoryItem | null>(null);
  const legacyJob = params.get('job');

  // Ancien lien (?job=…&ecran=video) : redirigé vers le job, qui ouvre l'étape enregistrée.
  useEffect(() => {
    if (legacyJob) navigate(`/jobs/${encodeURIComponent(legacyJob)}`, { replace: true });
  }, [legacyJob, navigate]);

  // Génération en cours sur le compte, proposée pour y revenir.
  useEffect(() => {
    if (legacyJob) return;
    getHistory()
      .then(({ items }) => setActiveJob(items.find((i) => i.kind === 'job' && (i.status === 'queued' || i.status === 'running')) ?? null))
      .catch(() => {});
  }, [legacyJob]);

  if (legacyJob) return null;

  return (
    <>
      {activeJob && (
        <section className="panel">
          <p>
            Une génération est en cours : <strong>{activeJob.title}</strong>
          </p>
          <div className="actions">
            <button type="button" onClick={() => openItem(activeJob)}>
              Reprendre la génération
            </button>
          </div>
        </section>
      )}
      <ScriptScreen
        script={script}
        sessionId={sessionId}
        onScript={setScript}
        onCreated={(id) => {
          setSessionId(newSessionId());
          navigate(`/jobs/${encodeURIComponent(id)}`);
        }}
        onDemo={startDemo}
      />
    </>
  );
}

function HistoryRoute() {
  const navigate = useNavigate();
  const { openItem } = useShell();
  return <HistoryScreen onBack={() => navigate('/')} onOpen={openItem} />;
}

function AdminStatsRoute() {
  const navigate = useNavigate();
  return <AdminStatsScreen onBack={() => navigate('/')} />;
}

function AccessRequestsRoute() {
  const navigate = useNavigate();
  return <AccessRequestsScreen onBack={() => navigate('/')} />;
}

// Un lien sans étape (/jobs/:id) : le serveur indique l'étape à ouvrir.
function JobRoute() {
  const { jobId = '' } = useParams();
  const navigate = useNavigate();
  useEffect(() => {
    getJob(jobId)
      .then((job) => navigate(cheminJob(jobId, ecranDuJob(job.etape)), { replace: true }))
      .catch(() => navigate('/', { replace: true }));
  }, [jobId, navigate]);
  return null;
}

function StoryboardRoute({ ecran }: { ecran: Exclude<EcranJob, 'video'> }) {
  const { jobId = '' } = useParams();
  return <StoryboardScreen key={jobId} jobId={jobId} step={ecran} />;
}

function VideoRoute() {
  const { jobId = '' } = useParams();
  const navigate = useNavigate();
  return (
    <div key={`video-${jobId}`} className="sb-view">
      <VideoScreen key={`video-${jobId}`} jobId={jobId} onBack={() => navigate(cheminJob(jobId, 'timeline'))} />
    </div>
  );
}

// Le basename suit la base de Vite (/gen/ en dev comme en build) : les routes restent relatives à l'application.
export const router = createBrowserRouter(
  [
    {
      element: <AppShell />,
      children: [
        { path: '/', element: <ScriptRoute /> },
        { path: '/historique', element: <HistoryRoute /> },
        { path: '/statistiques', element: <AdminStatsRoute /> },
        { path: '/demandes', element: <AccessRequestsRoute /> },
        { path: '/jobs/:jobId', element: <JobRoute /> },
        { path: '/jobs/:jobId/design', element: <StoryboardRoute ecran="design" /> },
        { path: '/jobs/:jobId/timeline', element: <StoryboardRoute ecran="timeline" /> },
        { path: '/jobs/:jobId/video', element: <VideoRoute /> },
        { path: '*', element: <Navigate to="/" replace /> },
      ],
    },
  ],
  { basename: import.meta.env.BASE_URL.replace(/\/$/, '') },
);
