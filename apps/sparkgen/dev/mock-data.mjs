export const MOCK_USER = {
  id: 1,
  login: 'dev-mock',
  name: 'Dev Mock',
  token: 'mock-token',
};

export const MOCK_SCRIPT =
  "Présentation de TeamSpark : une équipe qui transforme une idée en vidéo en quelques minutes.";

export function sceneHtml(titre, couleur) {
  return `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:${couleur};color:#fff;font-family:sans-serif;font-size:72px;font-weight:700">${titre}</div>`;
}

export function mockStoryboard(script = MOCK_SCRIPT) {
  const scenes = [
    { id: 's1', titre: 'Accroche', duree: 5, description: 'Titre animé sur fond sombre', animation: 'fade-in' },
    { id: 's2', titre: 'Le problème', duree: 6, description: 'Trois icônes qui apparaissent une à une', animation: 'slide-up' },
    {
      id: 's3', titre: 'Le choix', type: 'interactive', duree: 5, description: 'Question posée au spectateur', animation: 'fade-in',
      choix: [{ libelle: 'La solution', cible: 's4' }, { libelle: 'La démo', cible: 's5' }],
    },
    { id: 's4', titre: 'La solution', duree: 6, description: 'Logo TeamSpark qui se dessine', animation: 'scale', suivant: 's6' },
    { id: 's5', titre: 'La démo', duree: 6, description: 'Capture du tableau de bord', animation: 'slide-up', suivant: 's6' },
    { id: 's6', titre: 'Appel à l’action', duree: 5, description: 'Bouton et URL finale', animation: 'fade-in' },
  ];
  const palette = ['#1e293b', '#7c3aed', '#f59e0b', '#0ea5e9', '#16a34a', '#be185d'];
  return {
    version: 2,
    script,
    theme: {
      nom: 'Nuit TeamSpark',
      couleurs: ['#1e293b', '#7c3aed', '#0ea5e9'],
      ambiance: 'sobre et moderne',
      design: { typographie: 'sans', formes: 'arrondies', mouvement: 'dynamique', densite: 'aeree' },
    },
    scenes: scenes.map((s, i) => ({ ...s, html: sceneHtml(s.titre, palette[i]) })),
  };
}

// Storyboard de démonstration riche : plusieurs choix, branches qui se rejoignent, une boucle, un choix non relié, deux fins.
export function mockRichStoryboard(script = 'Démo interactive : un parcours à embranchements.') {
  const palette = ['#1e293b', '#7c3aed', '#f59e0b', '#0ea5e9', '#16a34a', '#be185d', '#14b8a6', '#6366f1', '#e11d48', '#0f766e'];
  const scenes = [
    { id: 'r1', titre: 'Accroche', duree: 5, description: 'Titre animé', animation: 'fade-in', suivant: 'r2' },
    {
      id: 'r2', titre: 'Qui es-tu ?', type: 'interactive', duree: 5, description: 'Question au spectateur', animation: 'fade-in',
      choix: [{ libelle: 'Développeur', cible: 'r3' }, { libelle: 'Product', cible: 'r4' }, { libelle: 'Direction', cible: 'r5' }],
    },
    {
      id: 'r3', titre: 'Pour les devs', type: 'interactive', duree: 6, description: 'Format préféré', animation: 'slide-up',
      choix: [{ libelle: 'Démo live', cible: 'r6' }, { libelle: 'Documentation', cible: 'r7' }],
    },
    { id: 'r4', titre: 'Pour le product', duree: 6, description: 'Parcours utilisateur', animation: 'slide-up', suivant: 'r6' },
    {
      id: 'r5', titre: 'Pour la direction', type: 'interactive', duree: 6, description: 'Ce qui compte', animation: 'scale',
      choix: [{ libelle: 'Chiffres', cible: 'r7' }, { libelle: 'Témoignage', cible: 'r8' }],
    },
    { id: 'r6', titre: 'La démo', duree: 7, description: 'Capture du tableau de bord', animation: 'slide-up', suivant: 'r9' },
    { id: 'r7', titre: 'La doc', duree: 6, description: 'Page de documentation', animation: 'fade-in', suivant: 'r9' },
    { id: 'r8', titre: 'Témoignage client', duree: 6, description: 'Citation à l’écran', animation: 'fade-in', suivant: null },
    {
      id: 'r9', titre: 'Et maintenant ?', type: 'interactive', duree: 5, description: 'Prochaine action', animation: 'scale',
      choix: [{ libelle: 'Essayer', cible: 'r10' }, { libelle: 'Revoir l’intro', cible: 'r1' }, { libelle: 'Plus tard', cible: null }],
    },
    { id: 'r10', titre: 'Essayer TeamSpark', duree: 5, description: 'Bouton et URL', animation: 'fade-in', suivant: null },
  ];
  return {
    version: 2,
    script,
    theme: { nom: 'Parcours TeamSpark', couleurs: ['#1e293b', '#7c3aed', '#0ea5e9'], ambiance: 'sobre et moderne' },
    scenes: scenes.map((s, i) => ({ ...s, html: sceneHtml(s.titre, palette[i]) })),
  };
}

export function mockPlan(script = MOCK_SCRIPT) {
  return mockStoryboard(script);
}
