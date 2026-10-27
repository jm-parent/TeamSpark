// Exemple préconstruit : un storyboard interactif fixe, sans appel au modèle.
// Scène 2 : choix « Oui » / « Non » menant aux scènes 2a et 2b. Les libellés sont le texte affiché sur les boutons de la maquette.

const page = (background, content) =>
  `<div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:36px;background:${background};color:#fff;font-family:sans-serif;text-align:center">${content}</div>`;

const bouton = (texte) =>
  `<div style="padding:18px 56px;border-radius:999px;background:#fff;color:#1e293b;font-size:44px;font-weight:700">${texte}</div>`;

const titre = (texte) => `<div style="font-size:72px;font-weight:700;max-width:1100px">${texte}</div>`;

export const METEO_EXAMPLE = {
  version: 2,
  script: [
    'Thème : simple et chaleureux, fond bleu nuit, accents jaune soleil.',
    'Scène 1 (5 s) : Question — « Veux-tu la météo de chez toi ? ». Animation : le texte apparaît en fondu.',
    'Scène 2 (6 s) : Choix — deux réponses, Oui ou Non. Animation : les deux boutons glissent depuis le bas.',
    'Scène 2a (5 s) : Oui — « Oui, voici la météo ». Animation : un soleil apparaît.',
    'Scène 2b (5 s) : Non — « Non, ok ». Animation : le texte apparaît en fondu.',
  ].join('\n'),
  theme: {
    nom: 'Météo',
    ambiance: 'simple et chaleureux',
    couleurs: ['#1e293b', '#facc15', '#38bdf8'],
  },
  scenes: [
    {
      id: 's1', titre: 'Question', duree: 5, animation: 'fade-in', suivant: 's2',
      description: 'Question posée au spectateur : « Veux-tu la météo de chez toi ? »',
      html: page('#1e293b', titre('Veux-tu la météo de chez toi ?')),
    },
    {
      id: 's2', titre: 'Choix', type: 'interactive', duree: 6, animation: 'slide-up',
      description: 'Deux réponses possibles : Oui ou Non',
      choix: [{ libelle: 'Oui', cible: 's2a' }, { libelle: 'Non', cible: 's2b' }],
      html: page('#1e293b', titre('Et toi ?') + `<div style="display:flex;gap:40px">${bouton('Oui')}${bouton('Non')}</div>`),
    },
    {
      id: 's2a', titre: 'Oui', duree: 5, animation: 'fade-in', suivant: null,
      description: 'Réponse Oui : la météo est affichée',
      html: page('#0ea5e9', titre('Oui, voici la météo') + '<div style="font-size:160px">☀️</div>'),
    },
    {
      id: 's2b', titre: 'Non', duree: 5, animation: 'fade-in', suivant: null,
      description: 'Réponse Non : fin de l’échange',
      html: page('#334155', titre('Non, ok')),
    },
  ],
};

// Exemple à embranchements : scène 3 interactive, puis deux branches de deux scènes, chacune finie par sa fin.
export const EMBRANCHEMENTS_EXAMPLE = {
  version: 2,
  script: [
    'Thème : élégant et sobre, fond bleu nuit, accents jaune soleil et turquoise.',
    'Scène 1 (5 s) : Accroche — « Bienvenue dans Sparks ». Animation : le titre apparaît en fondu.',
    'Scène 2 (6 s) : Présentation — un parcours qui s’adapte à vous. Animation : le texte monte depuis le bas.',
    'Scène 3 (5 s) : Choix — débutant ou expert ? Animation : deux boutons glissent depuis le bas.',
    'Scène 4a (6 s) : Débutant — commençons par les bases. Animation : les étapes apparaissent une à une.',
    'Scène 5a (5 s) : Fin débutant — bienvenue à bord. Animation : le message de bienvenue apparaît en fondu.',
    'Scène 4b (6 s) : Expert — passons aux options avancées. Animation : une grille de réglages se dessine.',
    'Scène 5b (5 s) : Fin expert — bon jeu. Animation : le titre zoome doucement.',
  ].join('\n'),
  theme: {
    nom: 'Embranchements',
    ambiance: 'élégant et sobre',
    couleurs: ['#1e293b', '#facc15', '#2dd4bf'],
  },
  scenes: [
    {
      id: 's1', titre: 'Accroche', duree: 5, animation: 'fade-in', suivant: 's2',
      description: 'Titre d’accueil',
      html: page('#1e293b', titre('Bienvenue dans Sparks')),
    },
    {
      id: 's2', titre: 'Présentation', duree: 6, animation: 'slide-up', suivant: 's3',
      description: 'Un parcours qui s’adapte à vous',
      html: page('#1e293b', titre('Un parcours qui s’adapte à vous')),
    },
    {
      id: 's3', titre: 'Choix', type: 'interactive', duree: 5, animation: 'slide-up',
      description: 'Deux réponses possibles : Débutant ou Expert',
      choix: [{ libelle: 'Débutant', cible: 's4a' }, { libelle: 'Expert', cible: 's4b' }],
      html: page('#1e293b', titre('Vous êtes plutôt…') + `<div style="display:flex;gap:40px">${bouton('Débutant')}${bouton('Expert')}</div>`),
    },
    {
      id: 's4a', titre: 'Débutant', duree: 6, animation: 'fade-in', suivant: 's5a',
      description: 'Branche débutant : les bases',
      html: page('#0ea5e9', titre('Commençons par les bases')),
    },
    {
      id: 's5a', titre: 'Fin débutant', duree: 5, animation: 'fade-in', suivant: null,
      description: 'Fin de la branche débutant',
      html: page('#0ea5e9', titre('Bienvenue à bord !')),
    },
    {
      id: 's4b', titre: 'Expert', duree: 6, animation: 'slide-up', suivant: 's5b',
      description: 'Branche expert : options avancées',
      html: page('#334155', titre('Passons aux options avancées')),
    },
    {
      id: 's5b', titre: 'Fin expert', duree: 5, animation: 'fade-in', suivant: null,
      description: 'Fin de la branche expert',
      html: page('#334155', titre('Bon jeu, expert !')),
    },
  ],
};
