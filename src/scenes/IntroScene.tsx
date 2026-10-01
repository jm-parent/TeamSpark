import { useScene, Wipes } from './scene';

const NAME = 'TeamSpark';

export default function IntroScene({ duration }: { duration: number }) {
  const root = useScene(duration, (tl) => {
    tl.from('.intro-logo', { scale: 0.6, opacity: 0, duration: 0.8, ease: 'back.out(1.7)' }, 0.2)
      .from('.intro-letter', { yPercent: 120, duration: 0.8, stagger: 0.05, ease: 'back.out(1.6)' }, 0.5)
      .from('.intro-line', { scaleX: 0, duration: 1, ease: 'power3.out' }, 1.1)
      .from('.intro-tag', { y: 30, opacity: 0, duration: 0.8, ease: 'power2.out' }, 1.4);
  });

  return (
    <div className="scene intro" ref={root}>
      <img className="intro-logo" src="/logo.png" alt="" />
      <h1 className="intro-name">
        {NAME.split('').map((c, i) => (
          <span className="mask" key={i}>
            <span className="intro-letter">{c}</span>
          </span>
        ))}
      </h1>
      <div className="intro-line" />
      <p className="intro-tag">Les initiatives de l'équipe, en lumière</p>
      <Wipes />
    </div>
  );
}
