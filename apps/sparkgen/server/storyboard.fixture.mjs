export const scene = (id, extra = {}) => ({
  id,
  titre: `Titre ${id}`,
  duree: 8,
  description: `Description ${id}`,
  animation: `Animation ${id}`,
  ...extra,
});

export const storyboard = (scenes = [scene('s1'), scene('s2')]) => ({
  version: 2,
  script: 'Un script',
  theme: { nom: 'Néon', couleurs: ['#000', '#7c5cff'], ambiance: 'Sombre' },
  scenes,
});
