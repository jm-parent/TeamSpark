import { useScene, Wipes } from './scene';

const GOALS = [
  { title: 'Valoriser', text: "Mettre en lumière les initiatives de l'équipe" },
  { title: 'Partager', text: 'Faire connaître les outils pour les réutiliser' },
  { title: 'Fédérer', text: 'Créer des synergies entre les projets' },
];

export default function OutroScene({ duration }: { duration: number }) {
  const root = useScene(duration, (tl) => {
    tl.from('.outro-title', { y: 40, opacity: 0, duration: 0.8, ease: 'power3.out' }, 0.4)
      .from('.outro-goal', { y: 60, opacity: 0, duration: 0.7, stagger: 0.25, ease: 'power3.out' }, 1)
      .from('.outro-cta', { y: 40, opacity: 0, duration: 0.8, ease: 'power2.out' }, 2.6);
  });

  return (
    <div className="scene outro" ref={root}>
      <h1 className="outro-title">Les objectifs de TeamSpark</h1>
      <div className="outro-goals">
        {GOALS.map((g) => (
          <div className="outro-goal" key={g.title}>
            <h2>{g.title}</h2>
            <p>{g.text}</p>
          </div>
        ))}
      </div>
      <div className="outro-cta">
        <p>Vous avez une initiative à partager ? Contactez-moi sur Teams</p>
        <strong>Jean-Marie PARENT</strong>
      </div>
      <Wipes />
    </div>
  );
}
