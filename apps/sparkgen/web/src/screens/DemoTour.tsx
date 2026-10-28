import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { getJob } from '../api.ts';
import { BEATS, mascotSpot } from '../demoTour.ts';
import { Mascot } from '../mascot/Mascot.tsx';
import { cheminJob } from '../paths.ts';

const TYPE_STEP = 3;
const TYPE_MS = 28;
const RETRY_MS = 150;
const RETRY_MAX = 40;

type Props = {
  demoId: string;
  setScript: (script: string) => void;
  onExit: (toScript: boolean) => void;
};

// Démo guidée : joue le parcours préparé hors ligne sur les vrais écrans. Aucun appel au modèle ni écriture.
export function DemoTour({ demoId, setScript, onExit }: Props) {
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [mascotRect, setMascotRect] = useState<DOMRect | null>(null);
  const [chip, setChip] = useState(false);
  const [pressing, setPressing] = useState(false);
  const [typing, setTyping] = useState(false);
  const scriptRef = useRef('');
  const beat = BEATS[index];

  useEffect(() => {
    getJob(demoId)
      .then((job) => {
        scriptRef.current = job.storyboard?.script ?? '';
        setReady(true);
      })
      .catch(() => setLoadError('La démonstration est indisponible pour le moment.'));
  }, [demoId]);

  // Chaque passage joue son animation ; le passage suivant ne vient qu'au clic sur « Suivant ».
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timers: number[] = [];
    let interval = 0;
    const after = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));

    setPressing(false);
    setTyping(false);
    if (beat.kind === 'open') navigate(cheminJob(demoId, 'video'));
    if (beat.kind === 'goto' && beat.page) navigate(cheminJob(demoId, beat.page));
    if (beat.kind === 'press') after(700, () => setPressing(true));
    if (beat.kind === 'drop') after(700, () => setChip(true));

    if (beat.kind === 'type') {
      const full = scriptRef.current;
      setScript('');
      if (reduce) {
        setScript(full);
      } else {
        let n = 0;
        setTyping(true);
        interval = window.setInterval(() => {
          n = Math.min(full.length, n + TYPE_STEP);
          setScript(full.slice(0, n));
          if (n === full.length) {
            window.clearInterval(interval);
            setTyping(false);
          }
        }, TYPE_MS);
      }
    }

    return () => {
      timers.forEach(window.clearTimeout);
      window.clearInterval(interval);
    };
    // Un passage ne rejoue qu'à son changement d'index.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  useEffect(() => {
    document.body.classList.add('demo-running');
    return () => document.body.classList.remove('demo-running');
  }, []);

  // Mesure l'élément mis en avant : il peut apparaître après une navigation, et il bouge au défilement.
  useEffect(() => {
    const selector = beat.target;
    const anchorSelector = beat.anchor;
    let tries = 0;
    let timer = 0;
    const measure = () => {
      const el = selector ? document.querySelector(selector) : null;
      const anchor = anchorSelector ? document.querySelector(anchorSelector) : null;
      setRect(el ? el.getBoundingClientRect() : null);
      setMascotRect((anchor ?? el)?.getBoundingClientRect() ?? null);
    };
    setRect(null);
    setMascotRect(null);
    const find = () => {
      const el = selector ? document.querySelector(selector) : null;
      if (selector && !el && tries++ < RETRY_MAX) {
        timer = window.setTimeout(find, RETRY_MS);
        return;
      }
      el?.scrollIntoView({ block: 'center', behavior: 'auto' });
      measure();
    };
    find();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [index, beat.target, beat.anchor]);

  const spot = beat.target && mascotRect ? mascotSpot(mascotRect, window.innerWidth, window.innerHeight) : null;
  const cursor =
    rect && (beat.kind === 'press' || beat.kind === 'drop')
      ? { left: rect.left + rect.width / 2, top: rect.top + rect.height / 2 }
      : null;
  // Le clic réel est bloqué pendant la démo, sauf sur le zip : il peut être téléchargé.
  const shielded = beat.kind !== 'open';

  return (
    <>
      {shielded && <div className="tour-shield" aria-hidden="true" />}
      {beat.target && rect ? (
        <div
          className="tour-spot"
          aria-hidden="true"
          style={{ left: rect.left - 6, top: rect.top - 6, width: rect.width + 12, height: rect.height + 12 }}
        />
      ) : (
        <div className="tour-veil" aria-hidden="true" />
      )}

      {cursor && (
        <div className={`tour-cursor${pressing ? ' is-pressing' : ''}`} style={{ left: cursor.left, top: cursor.top }} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="28" height="28">
            <path d="M5 3 L5 19 L9.5 14.8 L12.5 21 L15 19.8 L12 13.8 L18 13.8 Z" fill="currentColor" stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" />
          </svg>
        </div>
      )}

      {beat.target && (
        <div className={`tour-mascot${spot ? '' : ' is-docked'}`} style={spot ? { top: spot.top, left: spot.left } : undefined}>
          <Mascot signal={beat.signal} inline message={beat.text} />
        </div>
      )}

      {beat.card === 'intro' && (
        <div className="tour-card" role="dialog" aria-label="Démonstration guidée">
          <Mascot signal={beat.signal} inline message={beat.text} />
          {loadError && (
            <p className="alert" role="alert">
              {loadError}
            </p>
          )}
        </div>
      )}

      {beat.card === 'design' && (
        <div className="tour-card" role="dialog" aria-label="Choix du design">
          <h2>Choisir le design</h2>
          <div className="tour-drop" data-tour="design-drop">
            Déposez une image de référence, ou choisissez un fichier
          </div>
          {chip && <p className="tour-chip">meteo-reference.png</p>}
          <button type="button" className="tour-ok" data-tour="design-ok" disabled={!chip}>
            Utiliser ce design
          </button>
        </div>
      )}

      {beat.card === 'end' && (
        <div className="tour-card" role="dialog" aria-label="Fin de la démonstration">
          <Mascot signal={beat.signal} inline message={beat.text} />
          <div className="tour-choice">
            <button type="button" autoFocus onClick={() => onExit(true)}>
              Oui, à moi de jouer
            </button>
            <button type="button" className="secondary" onClick={() => onExit(false)}>
              Non, merci
            </button>
          </div>
        </div>
      )}

      {beat.kind !== 'end' && (
        <div className="tour-bar" role="group" aria-label="Commandes de la démonstration">
          <button
            type="button"
            autoFocus
            onClick={() => setIndex((i) => i + 1)}
            disabled={typing || (beat.kind === 'intro' && !ready)}
          >
            {beat.kind === 'intro' ? 'Commencer' : 'Suivant'}
          </button>
          <button type="button" className="secondary" onClick={() => onExit(false)}>
            Quitter la démo
          </button>
        </div>
      )}
    </>
  );
}
