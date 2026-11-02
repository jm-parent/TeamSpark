import { useEffect, useRef, useState, type CSSProperties } from 'react';
import SparkyArt from './SparkyArt';
import { IconButton } from '@sparks/ui/IconButton';
import { unlock } from './achievementsStore';
import SparkySeeds from './SparkySeeds';
import { fetchSeedQuota, getSeedBody, markEating, nearestSeeds, removeSeeds, useSeeds, vacuumSeeds, watchSeedQuota } from './seedsStore';
import { BUBBLE_MS, findTarget, getSparkyContext, pickGear, pickMood, sparkyDismiss, sparkyFeed, sparkyReact, sparkySay, sparkyExplain, sparkyTyping, useSparky, useSparkyBusy, visibleTargets, watchSparkyActivity, type Bubble, type Gear } from './sparkyStore';

const GROUND = 6;
const W = 96;
const H = 64;
const BUBBLE_EXIT_MS = 220;
const noMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), Math.max(a, b));

type View = { x: number; y: number; dx: number; dy: number; flip: boolean; pose?: string; gear?: Gear; ladder: number; walk: boolean };
const HOME: View = { x: 24, y: 0, dx: 0, dy: 0, flip: false, ladder: 0, walk: false };

// Vitesses (px/s) des déplacements vers l'élément montré.
const WALK_PX_S = 520;
const CLIMB_PX_S = 220;
const FLY_PX_S = 640;
const EAT_MS = 2400; // durée de l'animation « eating » (sparkyFeed)

// Attente interrompue par `signal` (Échap, clic sur Sparky, fermeture de la bulle).
const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((done) => {
    const t = setTimeout(done, ms);
    signal?.addEventListener('abort', () => (clearTimeout(t), done()), { once: true });
  });

export default function Sparky({ onFeedback }: { onFeedback: () => void }) {
  const { prefs, bubble, busy, thinking, typing, eating, hungry, emotion, effort, sleeping, startled } = useSparky();
  const [view, setViewState] = useState(HOME);
  const [menu, setMenu] = useState(false);
  const [advising, setAdvising] = useState(false);
  // La bulle reste montée le temps de l'animation de sortie.
  const [shown, setShown] = useState<Bubble>();
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (bubble) {
      setShown(bubble);
      setLeaving(false);
      return;
    }
    setLeaving(true);
    const t = setTimeout(() => (setShown(undefined), setLeaving(false)), BUBBLE_EXIT_MS);
    return () => clearTimeout(t);
  }, [bubble]);
  const viewRef = useRef(view);
  const trip = useRef<AbortController | undefined>(undefined);
  const alive = useRef(true);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const setView = (patch: Partial<View>) => setViewState((viewRef.current = { ...viewRef.current, ...patch }));

  useSparkyBusy(advising, { quoi: 'Je réfléchis à un conseil', pourquoi: 'pour vous dire quoi faire à cette étape' }, false); // sinon « C’est terminé ! » écraserait le conseil

  useEffect(() => {
    alive.current = true; // StrictMode remonte l'effet : le drapeau doit être réarmé
    return () => void (alive.current = false);
  }, []);

  // Saisie : tout évènement `input` de la page fait taper Sparky.
  useEffect(() => {
    document.addEventListener('input', sparkyTyping);
    return () => document.removeEventListener('input', sparkyTyping);
  }, []);

  // Sans activité pendant 30 s, Sparky s'endort ; il se réveille en sursaut dès qu'on revient.
  useEffect(() => watchSparkyActivity(), []);

  const mood = pickMood({ trip: !!view.pose, eating, hungry, emotion, effort, talking: !!bubble, thinking, startled, typing, sleeping });
  const idle = mood === 'idle' && !menu;

  // Graines (œuf de Pâques) : le quota est relu au démarrage, à la fin de chaque activité de Sparky, puis chaque minute.
  const { owed, ids: seedIds, vacuum } = useSeeds();
  const eatingSeeds = useRef(false);
  const working = !!busy;
  useEffect(() => {
    if (!working) void fetchSeedQuota();
  }, [working]);
  useEffect(() => watchSeedQuota(), []);
  // Il mange sa part dès qu'il est libre et réveillé.
  useEffect(() => {
    if (owed > 0 && !eatingSeeds.current && !trip.current && !working && !sleeping) void eatSeeds(owed);
  }, [owed, working, sleeping, view.pose]);

  // Une promenade en cours s'arrête net dès qu'il a autre chose à faire (dormir, travailler, taper…).
  useEffect(() => {
    const v = viewRef.current;
    if (mood === 'idle' || mood === 'trip' || !v.walk || v.pose) return;
    setView({ x: box.current?.getBoundingClientRect().left ?? v.x, dx: 0, walk: false });
  }, [mood]);

  // Promenade : de temps en temps, un petit tour vers un point au hasard de la bande.
  useEffect(() => {
    if (!idle || noMotion()) return;
    let walkEnd: ReturnType<typeof setTimeout>;
    const t = setTimeout(() => {
      const x = Math.random() * Math.max(0, innerWidth - W - 16) + 8;
      const dist = Math.abs(x - viewRef.current.x);
      setView({ x, dx: dist / 60, flip: x < viewRef.current.x, walk: true });
      walkEnd = setTimeout(() => setView({ walk: false }), (dist / 60) * 1000);
    }, 3000 + Math.random() * 5000);
    return () => (clearTimeout(t), clearTimeout(walkEnd));
  }, [idle, view.walk]);

  useEffect(() => {
    const onResize = () => setView({ x: clamp(viewRef.current.x, 8, innerWidth - W - 8), dx: 0 });
    addEventListener('resize', onResize);
    return () => removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!menu) return;
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const close = (refocus: boolean) => (setMenu(false), refocus && btn.current?.focus());
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close(true);
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && close(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => (document.removeEventListener('keydown', onKey), document.removeEventListener('pointerdown', onDown));
  }, [menu]);

  // Échap interrompt un trajet en cours.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && trip.current?.abort();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  async function goTo(el: HTMLElement, signal: AbortSignal) {
    const comfy = (r: DOMRect) => r.top > 80 && r.bottom < innerHeight - H - 40;
    if (!comfy(el.getBoundingClientRect())) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      await wait(500, signal);
    }
    const r = el.getBoundingClientRect();
    const left = r.left >= 130;
    const x = clamp(left ? r.left - 80 : r.right - 16, 8, innerWidth - W - 8);
    const lift = clamp(innerHeight - r.bottom - GROUND, 0, innerHeight - GROUND - H - 8);
    const from = viewRef.current;
    const gear = pickGear(Math.abs(x - from.x), lift);
    const walkSecs = Math.abs(x - from.x) / WALK_PX_S + 0.1;
    if (gear === 'walk' || gear === 'ladder') {
      setView({ x, dx: walkSecs, flip: !left, pose: 'walk' });
      await wait(walkSecs * 1000 + 50);
      if (gear === 'ladder') {
        setView({ ladder: lift, pose: 'idle', gear });
        await wait(250);
        const climb = lift / CLIMB_PX_S + 0.15;
        setView({ y: lift, dy: climb, pose: 'climb', gear });
        await wait(climb * 1000 + 75);
      }
    } else {
      const secs = Math.max(Math.hypot(x - from.x, lift) / FLY_PX_S, 0.35);
      setView({ x, y: lift, dx: secs, dy: secs, flip: !left, pose: gear === 'wings' ? 'fly' : 'jet', gear });
      await wait(secs * 1000 + 75);
    }
    setView({ pose: gear === 'wings' ? 'fly' : gear === 'jetpack' ? 'jet' : 'point' });
  }

  async function goHome(home: number) {
    const v = viewRef.current;
    if (v.gear === 'ladder') {
      const down = v.y / CLIMB_PX_S + 0.15;
      setView({ y: 0, dy: down, pose: 'climb' });
      await wait(down * 1000 + 75);
      setView({ ladder: 0, pose: 'idle', gear: undefined });
      await wait(250);
    } else if (v.gear) {
      const secs = Math.max(Math.hypot(home - v.x, v.y) / FLY_PX_S, 0.35);
      setView({ x: home, y: 0, dx: secs, dy: secs, flip: home < v.x });
      await wait(secs * 1000 + 75);
    }
    const dist = Math.abs(home - viewRef.current.x);
    setView({ x: home, dx: dist / WALK_PX_S + 0.1, flip: home < viewRef.current.x, pose: 'walk', gear: undefined, y: 0 });
    await wait((dist / WALK_PX_S) * 1000 + 150);
    setView({ pose: undefined, dx: 0, dy: 0, walk: false });
  }

  async function showTarget(el: HTMLElement) {
    const ctl = new AbortController();
    trip.current = ctl;
    const home = viewRef.current.x;
    const motion = !noMotion();
    el.dataset.sparkyOn = '';
    try {
      if (motion) await goTo(el, ctl.signal);
      await wait(motion ? 9000 : 8000, ctl.signal);
    } finally {
      delete el.dataset.sparkyOn;
      trip.current = undefined;
      if (motion && alive.current) await goHome(home);
    }
  }

  async function eatSeeds(n: number) {
    const picks = nearestSeeds(n, viewRef.current.x + W / 2);
    if (!picks.length) return;
    const ctl = new AbortController();
    trip.current = ctl;
    eatingSeeds.current = true;
    try {
      if (!prefs.visible) return;
      if (!noMotion()) {
        sparkyReact('hungry'); // il a faim : son ventre gargouille avant d'aller manger
        await wait(1400, ctl.signal);
        if (ctl.signal.aborted) return;
        // ponytail: il vise le centre du groupe de graines ; elles ne sont pas mangées une à une
        const xs = picks.map((id) => getSeedBody(id)?.x ?? 0);
        const x = clamp(xs.reduce((a, b) => a + b, 0) / xs.length - W / 2, 8, innerWidth - W - 8);
        const secs = Math.abs(x - viewRef.current.x) / WALK_PX_S + 0.1;
        setView({ x, dx: secs, flip: x < viewRef.current.x, pose: 'walk' });
        await wait(secs * 1000 + 50, ctl.signal);
        setView({ pose: undefined, dx: 0, walk: false });
      }
      if (ctl.signal.aborted) return;
      sparkyFeed();
      markEating(picks);
      await wait(EAT_MS, ctl.signal);
    } finally {
      if (alive.current && ctl.signal.aborted) setView({ x: box.current?.getBoundingClientRect().left ?? viewRef.current.x, dx: 0, pose: undefined, walk: false });
      trip.current = undefined;
      eatingSeeds.current = false;
      removeSeeds(picks);
    }
  }

  async function advise() {
    setMenu(false);
    if (advising || trip.current) return;
    sparkyDismiss();
    setAdvising(true);
    let msg = 'Je n’arrive pas à réfléchir, réessayez dans un instant.';
    try {
      const { step, filled } = getSparkyContext();
      const targets = visibleTargets();
      const lastError = bubble?.kind === 'error' ? bubble.text : '';
      const r = await fetch('/api/sparky-advice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step, filled, targets, lastError }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok || !body.text) {
        if (r.status === 429 && body.error) msg = body.error;
        throw new Error();
      }
      const el = body.target && targets.includes(body.target) ? findTarget(body.target) : undefined;
      sparkySay(body.text, 'advice');
      unlock('advice');
      if (el) void showTarget(el);
    } catch {
      sparkyReact('confused');
      sparkySay(msg, 'hint');
    } finally {
      setAdvising(false);
    }
  }

  const feed = () => (setMenu(false), sparkyFeed(), unlock('feed'));

  if (!prefs.visible) return null;

  const pose = view.pose ?? (view.walk ? 'walk' : mood);
  const side = view.x < 120 ? 'bl' : view.x > innerWidth - W - 160 ? 'br' : 'bc';
  const below = view.y > innerHeight - 300;
  const style = { left: view.x, bottom: GROUND + view.y, '--dx': `${view.dx}s`, '--dy': `${view.dy}s` } as CSSProperties;

  return (
    <>
      <div className="sparky-ground" aria-hidden="true" />
      <SparkySeeds />
      {view.ladder > 0 && <div className="sparky-ladder" style={{ left: view.x + 30, height: view.ladder }} aria-hidden="true" />}
      <div ref={box} className={`sparky ${side}${below ? ' below' : ''}${view.x > innerWidth - W - 200 ? ' menu-left' : ''}`} style={style}>
        {shown && (
          <div
            key={shown.id}
            className={`sparky-bubble ${shown.kind}${leaving ? ' leaving' : ''}`}
            style={{ '--ttl': `${BUBBLE_MS[shown.kind]}ms`, '--bubble-scale': prefs.bubbleScale } as CSSProperties}
            role={shown.kind === 'error' ? 'alert' : 'status'}
          >
            <span>{shown.text}</span>
            {shown.actions?.map((a) => (
              <button key={a.label} type="button" className="bubble-action" onClick={() => (trip.current?.abort(), sparkyDismiss(shown.id), a.run())}>
                {a.label}
              </button>
            ))}
            <IconButton type="button" appearance="ghost" aria-label="Fermer le message" onClick={() => (trip.current?.abort(), sparkyDismiss(shown.id))}>✕</IconButton>
          </div>
        )}
        {menu && (
          <div className="sparky-menu" role="menu" aria-label="Sparky">
            <button type="button" role="menuitem" onClick={feed}>Nourrir Sparky</button>
            <button type="button" role="menuitem" onClick={advise}>Que dois-je faire ?</button>
            <button type="button" role="menuitem" onClick={() => (setMenu(false), onFeedback())}>Signaler un problème</button>
            {seedIds.length > 0 && !vacuum && (
              <button type="button" role="menuitem" onClick={() => (setMenu(false), vacuumSeeds())}>Passer l’aspirateur</button>
            )}
          </div>
        )}
        <button
          ref={btn}
          type="button"
          className="sparky-btn"
          aria-label={busy ? 'Sparky est occupé : demandez-lui ce qu’il fait' : 'Sparky, votre assistant'}
          aria-haspopup={busy ? undefined : 'menu'}
          aria-expanded={busy ? undefined : menu}
          onClick={() => (trip.current ? trip.current.abort() : busy ? (setMenu(false), sparkyExplain()) : setMenu((m) => !m))}
        >
          <SparkyArt prefs={prefs} pose={pose} gear={view.gear} flip={view.flip} />
        </button>
      </div>
    </>
  );
}
