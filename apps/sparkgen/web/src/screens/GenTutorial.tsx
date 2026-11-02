import { useState } from 'react';
import { Button } from '@sparks/ui/Button';

const TUTORIAL_KEY = 'sparkgen.tutorial.vu';

export function hasSeenTutorial(): boolean {
  try {
    return localStorage.getItem(TUTORIAL_KEY) === '1';
  } catch {
    return true;
  }
}

export function markTutorialSeen() {
  try {
    localStorage.setItem(TUTORIAL_KEY, '1');
  } catch {
    // Stockage indisponible : le tutoriel reste accessible depuis le menu de profil.
  }
}

const STEPS = [
  {
    title: 'Décrivez le script',
    text: 'Écrivez ou collez le texte de votre vidéo. Le storyboard est construit à partir de ce script.',
  },
  {
    title: 'Choisissez le design',
    text: 'Détectez le design depuis vos fichiers ou personnalisez le thème. Il guide toutes les maquettes.',
  },
  {
    title: 'Éditez le storyboard',
    text: 'Ajustez les scènes et les prompts, puis générez les maquettes et la vidéo.',
  },
];

// Tutoriel en trois étapes, affiché à la première arrivée puis depuis le menu de profil.
export function GenTutorial({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(0);
  const last = step === STEPS.length - 1;
  const current = STEPS[step];

  return (
    <section className="panel gen-tutorial" aria-labelledby="gen-tutorial-title">
      <ol className="gen-tutorial-steps">
        {STEPS.map((s, i) => (
          <li key={s.title} aria-current={i === step ? 'step' : undefined} className={i === step ? 'is-current' : undefined}>
            <span className="gen-tutorial-index">{i + 1}</span>
            <span>{s.title}</span>
          </li>
        ))}
      </ol>
      <h2 id="gen-tutorial-title">
        Étape {step + 1} : {current.title}
      </h2>
      <p className="muted">{current.text}</p>
      <div className="actions gen-tutorial-actions">
        {step > 0 ? (
          <Button appearance="secondary" onClick={() => setStep(step - 1)}>
            Précédent
          </Button>
        ) : (
          <span />
        )}
        {last ? (
          <Button onClick={onDone}>
            Commencer
          </Button>
        ) : (
          <Button onClick={() => setStep(step + 1)}>
            Suivant
          </Button>
        )}
      </div>
    </section>
  );
}
