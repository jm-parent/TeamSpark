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
    },
    scenes: scenes.map((s, i) => ({ ...s, html: sceneHtml(s.titre, palette[i]) })),
  };
}

export function mockPlan(script = MOCK_SCRIPT) {
  return mockStoryboard(script);
}
