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
