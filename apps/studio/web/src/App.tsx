import { useEffect, useState } from 'react';
import Brand from './Brand';
import { clearDraft } from './draft';
import JobScreen from './JobScreen';
import Login from './Login';
import NewJob from './NewJob';
import Sparky from './Sparky';
import SparkySettings from './SparkySettings';
import ThemeSwitcher from './Theme';

type Auth = 'loading' | 'out' | { login: string };

const idFromHash = () => location.hash.match(/^#\/job\/([\w-]+)$/)?.[1];
const editFromHash = () => location.hash.match(/^#\/edit\/([\w-]+)$/)?.[1];

export default function App() {
  const [auth, setAuth] = useState<Auth>('loading');
  const [jobId, setJobId] = useState(idFromHash());
  const [editId, setEditId] = useState(editFromHash());

  useEffect(() => {
    fetch('/api/me')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((u: { login: string }) => setAuth(u))
      .catch(() => setAuth('out'));
    const onHash = () => (setJobId(idFromHash()), setEditId(editFromHash()));
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  const logout = () =>
    fetch('/auth/logout', { method: 'POST' }).then(() => {
      if (typeof auth === 'object') clearDraft(auth.login); // le brouillon ne reste pas sur un poste partagé
      setAuth('out');
    });
  const reset = () => (location.hash = '');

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
      <header className="bar">
        <Brand />
        <div className="who">
          <ThemeSwitcher />
          <SparkySettings />
          {auth.login}
          <button className="link" onClick={logout}>Se déconnecter</button>
        </div>
      </header>
      <main className="app-main">
        {jobId ? (
          <JobScreen id={jobId} onReset={reset} />
        ) : (
          <NewJob login={auth.login} editId={editId} onStarted={(id) => (location.hash = `#/job/${id}`)} />
        )}
      </main>
      <div className="version">v{__APP_VERSION__}</div>
      <Sparky />
    </div>
  );
}
