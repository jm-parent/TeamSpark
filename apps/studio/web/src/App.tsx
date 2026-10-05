import { useEffect, useState } from 'react';
import Brand from './Brand';
import Form from './Form';
import JobScreen from './JobScreen';
import Login from './Login';
import ThemeSwitcher from './Theme';

type Auth = 'loading' | 'out' | { login: string };

const idFromHash = () => location.hash.match(/^#\/job\/([\w-]+)$/)?.[1];

export default function App() {
  const [auth, setAuth] = useState<Auth>('loading');
  const [jobId, setJobId] = useState(idFromHash());

  useEffect(() => {
    fetch('/api/me')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((u: { login: string }) => setAuth(u))
      .catch(() => setAuth('out'));
    const onHash = () => setJobId(idFromHash());
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  const logout = () => fetch('/auth/logout', { method: 'POST' }).then(() => setAuth('out'));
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
        <p className="who">
          <ThemeSwitcher />
          {auth.login}
          <button className="link" onClick={logout}>Se déconnecter</button>
        </p>
      </header>
      <main className="app-main">
        {jobId ? (
          <JobScreen id={jobId} onReset={reset} />
        ) : (
          <Form onStarted={(id) => (location.hash = `#/job/${id}`)} />
        )}
      </main>
      <div className="version">v{__APP_VERSION__}</div>
    </div>
  );
}
