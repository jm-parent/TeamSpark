import type { ReactNode } from 'react';
import type { Kind } from './draft';

const icon = (paths: ReactNode) => (
  <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {paths}
  </svg>
);

export const FLOW_NAMES: Record<Kind, string> = { tech: 'TechFlow', general: 'GenFlow', deck: 'FileFlow', tour: 'ShowFlow', folder: 'SrcFlow', test: 'TestFlow' };

const CARDS: { kind: Kind; logo: ReactNode; text: string; points: string[]; beta?: boolean }[] = [
  {
    kind: 'tech',
    logo: icon(
      <>
        <path d="m8 7-5 5 5 5" />
        <path d="m16 7 5 5-5 5" />
        <path d="m13.5 5-3 14" />
      </>,
    ),
    text: 'Vous avez un dépôt GitHub ou Azure DevOps.',
    points: ['Import du README et des métadonnées', 'Analyse du code par l’IA (optionnelle)', 'Champs pré-remplis à relire et compléter'],
  },
  {
    kind: 'general',
    logo: icon(
      <>
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
        <path d="m5.6 5.6 2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
        <circle cx="12" cy="12" r="2.5" />
      </>,
    ),
    text: 'Pas de dépôt, mais vous connaissez votre projet.',
    points: ['Saisie guidée en plusieurs étapes', 'Exemples préremplis pour démarrer', 'Captures et logo importés à la main'],
  },
  {
    kind: 'deck',
    logo: icon(
      <>
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M12 16v4M8 20h8" />
        <path d="m10 8.5 4 2-4 2z" />
      </>,
    ),
    text: 'Vous avez déjà un document (présentation, Word ou PDF).',
    points: ['Import d’un .pptx, .docx ou .pdf', 'Texte, notes et pages analysés par l’IA', 'Aperçus proposés pour la vidéo, ajustables'],
  },
  {
    kind: 'tour',
    logo: icon(
      <>
        <path d="M5 3l14 7-6 2-2 6z" />
        <path d="m13 13 5 5" />
      </>,
    ),
    text: 'Vous préférez montrer le produit en action.',
    points: ['Vous vous connectez et naviguez normalement', 'Parcours et captures enregistrés par l’extension', 'Mots de passe et champs sensibles masqués'],
  },
  {
    kind: 'folder',
    logo: icon(
      <>
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <path d="m10 11-2 2 2 2M14 11l2 2-2 2" />
      </>,
    ),
    text: 'Votre code est sur votre poste, sans dépôt.',
    points: ['Sélection d’un dossier local (souvent src)', 'Build, binaires et secrets ignorés', 'Analyse du code par l’IA, champs pré-remplis'],
  },
  {
    kind: 'test',
    logo: icon(
      <>
        <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3" />
        <path d="m8.5 15 2.5 2.5 4.5-4.5" />
      </>,
    ),
    text: 'Vous avez des tests Playwright (.ts) qui parcourent votre site.',
    points: ['Tests exécutés sur votre poste, avec votre navigateur', 'Captures et clics enregistrés pendant le test', 'Le déroulé des tests devient le contexte de la vidéo'],
    beta: true,
  },
];

export default function ChoiceScreen({ onChoose, onFresh, hasDraft }: { onChoose: (k: Kind) => void; onFresh: () => void; hasDraft: boolean }) {
  return (
    <div className="ts-form">
      <div>
        <h1>Quelle est votre initiative ?</h1>
        <p className="lead">
          Choisissez le parcours adapté.
          {hasDraft && (
            <>
              {' '}
              Votre session en cours est enregistrée : choisir le même parcours la reprend, un autre parcours la laisse dans l’historique.{' '}
              <button type="button" className="link" onClick={onFresh}>Repartir de zéro</button>
            </>
          )}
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
            {c.beta && <span className="kind-beta">Bêta</span>}
            <span className="kind-logo">{c.logo}</span>
            <h2>{FLOW_NAMES[c.kind]}</h2>
            <p>{c.text}</p>
            <ul>
              {c.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <span className="kind-cta">Commencer →</span>
          </button>
        ))}
      </div>
    </div>
  );
}
