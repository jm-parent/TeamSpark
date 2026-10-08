import type { Kind } from './draft';

const CARDS: { kind: Kind; title: string; text: string; points: string[] }[] = [
  {
    kind: 'tech',
    title: 'Initiative technique',
    text: 'Vous avez accès à un dépôt GitHub ou Azure DevOps.',
    points: ['Import du README et des métadonnées', 'Analyse du code par l’IA (optionnelle)', 'Champs pré-remplis à relire et compléter'],
  },
  {
    kind: 'general',
    title: 'Initiative généraliste',
    text: 'Pas de dépôt, mais vous disposez d’informations sur votre projet.',
    points: ['Saisie guidée en plusieurs étapes', 'Exemples préremplis pour démarrer', 'Captures et logo importés à la main'],
  },
  {
    kind: 'deck',
    title: 'Présentation PowerPoint',
    text: 'Vous avez un support de présentation du projet.',
    points: ['Import d’un fichier .pptx', 'Texte, notes et slides analysés par l’IA', 'Slides proposées pour la vidéo, ajustables'],
  },
];

export default function ChoiceScreen({ onChoose, hasDraft }: { onChoose: (k: Kind) => void; hasDraft: boolean }) {
  return (
    <div className="ts-form">
      <div>
        <h1>Quelle est votre initiative ?</h1>
        <p className="lead">
          Choisissez le parcours adapté.{hasDraft && ' Les informations déjà saisies sont effacées si vous changez de parcours.'}
        </p>
      </div>
      <div className="kind-cards">
        {CARDS.map((c) => (
          <button
            key={c.kind}
            type="button"
            className="kind-card"
            onClick={() => onChoose(c.kind)}
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
              e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
            }}
          >
            <h2>{c.title}</h2>
            <p>{c.text}</p>
            <ul>
              {c.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </button>
        ))}
      </div>
    </div>
  );
}
