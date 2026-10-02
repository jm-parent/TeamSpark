import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import Stage from './Stage';
import IntroScene from './scenes/IntroScene';
import OutroScene from './scenes/OutroScene';
import ProjectScene from './scenes/ProjectScene';
import type { Manifest } from './types';

const INTRO_S = 5;
const OUTRO_S = 12;
const POLL_MS = 15_000;
const MAX_UPTIME_MS = 12 * 3600_000;

const shuffled = (n: number) => {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Une scène qui plante ne doit jamais figer la TV : on passe à la suivante.
class Boundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function App() {
  const [manifest, setManifest] = useState<Manifest>();
  const [step, setStep] = useState(0);
  const [order, setOrder] = useState<number[]>([]);
  const latestVersion = useRef<string | undefined>(undefined);
  const bootedAt = useRef(Date.now());

  useEffect(() => {
    const load = () =>
      fetch('/manifest.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((m: Manifest) => {
          latestVersion.current = m.version;
          setOrder((o) => (o.length ? o : shuffled(m.projects.length)));
          setManifest((prev) => prev ?? m);
        })
        .catch(() => {});
    load();
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, []);

  const count = manifest ? manifest.projects.length + 2 : 1;
  const pos = step % count;
  const isOutro = !!manifest && pos === count - 1;
  const project = manifest && pos > 0 && !isOutro ? manifest.projects[order[pos - 1]] : undefined;
  const duration = project ? project.duration : isOutro ? OUTRO_S : INTRO_S;

  const next = () => {
    const wraps = (step + 1) % count === 0;
    const outdated = latestVersion.current !== manifest?.version;
    if (outdated || (wraps && Date.now() - bootedAt.current > MAX_UPTIME_MS)) return window.location.reload();
    if (wraps) setOrder(shuffled(order.length));
    setStep(step + 1);
  };

  useEffect(() => {
    if (!manifest) return;
    const t = setTimeout(next, duration * 1000);
    return () => clearTimeout(t);
  }, [manifest, step]);

  return (
    <Stage>
      {manifest && (
        <Boundary key={step} onError={next}>
          {project ? (
            <ProjectScene project={project} />
          ) : isOutro ? (
            <OutroScene duration={OUTRO_S} />
          ) : (
            <IntroScene duration={INTRO_S} />
          )}
        </Boundary>
      )}
      {manifest && <div className="version">v{manifest.version}</div>}
    </Stage>
  );
}
