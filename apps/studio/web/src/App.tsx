import { useEffect, useState } from 'react';
import AppHeader from '@sparks/ui/AppHeader';
import AccountMenu from './AccountMenu';
import Achievements, { AchievementToast } from './Achievements';
import { startAchievements, watchIdle } from './achievementsStore';
import { loginUrl } from './base';
import Admin from './Admin';
import AdminStats from './AdminStats';
import AdminFeedback from './AdminFeedback';
import Feedback from './Feedback';
import History from './History';
import { clearDraft } from './draft';
import JobScreen from './JobScreen';
import Login from './Login';
import NewJob from './NewJob';
import Settings from './Settings';
import Sparky from './Sparky';
import SparkySettings from './SparkySettings';

type Auth = 'loading' | 'out' | { login: string; name?: string; admin?: boolean; foundry?: boolean; engine?: 'copilot' | 'foundry' };

const idFromHash = () => location.hash.match(/^#\/job\/([\w-]+)$/)?.[1];
const editFromHash = () => location.hash.match(/^#\/edit\/([\w-]+)$/)?.[1];
const adminFromHash = () => location.hash === '#/admin';
const statsFromHash = () => location.hash === '#/admin/stats';
const feedbackFromHash = () => location.hash === '#/admin/feedback';
const historyFromHash = () => location.hash === '#/history';
const resumeFromHash = () => location.hash.match(/^#\/resume\/([\w-]+)$/)?.[1];

export default function App() {
  const [auth, setAuth] = useState<Auth>('loading');
  const [jobId, setJobId] = useState(idFromHash());
  const [editId, setEditId] = useState(editFromHash());
  const [admin, setAdmin] = useState(adminFromHash());
  const [stats, setStats] = useState(statsFromHash());
  const [feedbackPage, setFeedbackPage] = useState(feedbackFromHash());
  const [history, setHistory] = useState(historyFromHash());
  const [resumeId, setResumeId] = useState(resumeFromHash());
  const [dialog, setDialog] = useState<'sparky' | 'engine' | 'achievements' | 'feedback'>();
  const login = typeof auth === 'object' ? auth.login : undefined;

  useEffect(() => {
    if (!login) return;
    void startAchievements(login);
    return watchIdle();
  }, [login]);

  useEffect(() => {
    fetch('/api/me')
      .then((r) => {
        // Pas de session : la connexion GitHub se fait sur Sparks, qui nous ramène ici ensuite.
        if (r.status === 401) location.replace(loginUrl());
        return r.ok ? r.json() : Promise.reject();
      })
      .then((u: Exclude<Auth, 'loading' | 'out'>) => setAuth(u))
      .catch(() => setAuth('out'));
    const onHash = () => (setJobId(idFromHash()), setEditId(editFromHash()), setAdmin(adminFromHash()), setStats(statsFromHash()), setFeedbackPage(feedbackFromHash()), setHistory(historyFromHash()), setResumeId(resumeFromHash()));
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  // La déconnexion se fait sur Sparks : on y retourne, où l'écran de connexion s'affiche.
  const logout = () =>
    fetch('/auth/logout', { method: 'POST' }).then(() => {
      if (typeof auth === 'object') clearDraft(auth.login); // le brouillon ne reste pas sur un poste partagé
      location.assign('/');
    });
  const reset = () => (location.hash = '#/');

  if (auth === 'loading') return null;
  if (auth === 'out')
    return (
      <>
        <Login />
        <div className="version">v{__APP_VERSION__}</div>
      </>
    );

  return (
    <div className="app">
      <AppHeader
        app="Studio"
        appHref="#/"
        right={<AccountMenu account={auth} onLogout={logout} onSparky={() => setDialog('sparky')} onAchievements={() => setDialog('achievements')} onFeedback={() => setDialog('feedback')} onEngine={() => setDialog('engine')} />}
      />
      <SparkySettings open={dialog === 'sparky'} onClose={() => setDialog(undefined)} />
      <Achievements open={dialog === 'achievements'} onClose={() => setDialog(undefined)} />
              <Feedback open={dialog === 'feedback'} onClose={() => setDialog(undefined)} />
      <AchievementToast />
      {auth.foundry && <Settings engine={auth.engine ?? 'copilot'} open={dialog === 'engine'} onClose={() => setDialog(undefined)} />}
      <main className="app-main">
        {feedbackPage && auth.admin ? (
          <AdminFeedback onBack={() => (location.hash = '#/admin')} />
        ) : stats && auth.admin ? (
          <AdminStats onBack={() => (location.hash = '#/admin')} />
        ) : admin && auth.admin ? (
          <Admin onBack={reset} />
        ) : history ? (
          <History onBack={reset} />
        ) : jobId ? (
          <JobScreen id={jobId} onReset={reset} />
        ) : (
          <NewJob login={auth.login} editId={editId} resumeId={resumeId} onStarted={(id) => (location.hash = `#/job/${id}`)} />
        )}
      </main>
      <div className="version">v{__APP_VERSION__}</div>
      <Sparky onFeedback={() => setDialog('feedback')} />
    </div>
  );
}
