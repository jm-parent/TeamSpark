import { useEffect, useState } from 'react';
import Form from './Form';
import JobScreen from './JobScreen';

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

  return (
    <div className="shell">
      <header>
        <h1>
          TeamSpark <span>Studio</span>
        </h1>
        {typeof auth === 'object' && (
          <p>
            {auth.login} · <button className="link" onClick={logout}>Se déconnecter</button>
          </p>
        )}
      </header>
      <main>
        {auth === 'loading' ? null : auth === 'out' ? (
          <section className="card center">
            <h2>Présentez votre initiative sur TeamSpark</h2>
            <p>
              Décrivez votre projet : Studio génère la fiche <code>project.md</code>, le logo et la vidéo, prêts à rejoindre l'écran
              d'équipe. La génération utilise votre accès GitHub Copilot.
            </p>
            <a className="btn" href="/auth/login">Se connecter avec GitHub</a>
          </section>
        ) : jobId ? (
          <JobScreen id={jobId} onReset={reset} />
        ) : (
          <Form onStarted={(id) => (location.hash = `#/job/${id}`)} />
        )}
      </main>
      <div className="version">v{__APP_VERSION__}</div>
    </div>
  );
}
