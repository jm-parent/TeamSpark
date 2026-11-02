// Modèles de script proposés à l'écran de saisie. Même format que celui produit par « Améliorer avec l'IA » :
// une ligne « Thème : … » puis une ligne par scène « Scène N (durée) : titre — ce qui se passe. Animation : … ».
export type Template = { id: string; label: string; description: string; script: string };

// Nombre de scènes d'un script : une ligne « Scène N (durée) : … » par scène.
export function countScenes(script: string): number {
  return script.split('\n').filter((ligne) => /^Scène \d+ \(/.test(ligne)).length;
}

export const TEMPLATES: Template[] = [
  {
    id: 'lancement',
    label: 'Lancement',
    description: 'Problème, révélation, bénéfices & CTA final',
    script: [
      'Thème : moderne et énergique, fond sombre, accents violet et vert menthe.',
      'Scène 1 (6 s) : Le problème — une équipe perd du temps sur des tâches répétitives. Animation : des icônes de tâches s’empilent puis débordent de l’écran.',
      'Scène 2 (8 s) : Notre solution — présentation du produit et de son nom. Animation : le logo apparaît en fondu avec un halo lumineux, le slogan glisse depuis le bas.',
      'Scène 3 (12 s) : Trois bénéfices clés — gain de temps, simplicité, collaboration. Animation : trois cartes entrent l’une après l’autre avec un léger rebond.',
      'Scène 4 (6 s) : Appel à l’action — essayez dès aujourd’hui. Animation : un bouton pulse, l’adresse du site s’écrit lettre par lettre.',
    ].join('\n'),
  },
  {
    id: 'fonctionnalite',
    label: 'Feature',
    description: 'Mise en lumière d’une mise à jour majeure',
    script: [
      'Thème : clair et lumineux, fond blanc, accents bleu azur et jaune safran.',
      'Scène 1 (5 s) : Nouveauté — annonce de la fonctionnalité. Animation : une bannière « Nouveau » traverse l’écran et fait apparaître le titre.',
      'Scène 2 (10 s) : Avant / après — ce qui change pour l’utilisateur. Animation : un écran se divise en deux, la partie « avant » se fane tandis que la partie « après » s’illumine.',
      'Scène 3 (10 s) : Comment ça marche — trois étapes simples. Animation : des pastilles numérotées 1, 2, 3 s’allument en séquence, reliées par une ligne qui se dessine.',
      'Scène 4 (5 s) : Disponible maintenant — où la trouver. Animation : une flèche pointe vers un bouton qui se met en surbrillance.',
    ].join('\n'),
  },
  {
    id: 'equipe',
    label: 'Équipe',
    description: 'Culture d’entreprise et talents engagés',
    script: [
      'Thème : chaleureux et humain, fond crème, accents corail et bleu nuit.',
      'Scène 1 (6 s) : Bienvenue — qui nous sommes. Animation : le nom de l’équipe se déploie avec des formes douces qui flottent en arrière-plan.',
      'Scène 2 (12 s) : Les visages — quatre membres avec leur rôle. Animation : quatre cercles aux initiales apparaissent en cascade, chaque rôle se révèle au survol.',
      'Scène 3 (8 s) : Notre mission — ce qui nous rassemble. Animation : une phrase clé s’affiche mot par mot, un fil lumineux relie les cercles.',
      'Scène 4 (5 s) : Contact — comment nous joindre. Animation : une enveloppe s’ouvre et laisse sortir l’adresse e-mail.',
    ].join('\n'),
  },
  {
    id: 'tutoriel',
    label: 'Tutoriel',
    description: 'Guide pratique étape par étape',
    script: [
      'Thème : pédagogique et épuré, fond bleu nuit, accents orange et blanc.',
      'Scène 1 (5 s) : Objectif — ce que vous saurez faire à la fin. Animation : le titre se tape comme dans un terminal, une coche verte valide l’objectif.',
      'Scène 2 (10 s) : Étape 1 — préparer ce qu’il faut. Animation : une liste de prérequis se coche ligne par ligne.',
      'Scène 3 (12 s) : Étape 2 — réaliser l’action principale. Animation : un curseur se déplace sur une fenêtre, clique, et un panneau d’explication glisse depuis la droite.',
      'Scène 4 (8 s) : Résultat et astuces — vérifier que tout fonctionne. Animation : un message de succès apparaît avec des confettis, puis deux astuces défilent.',
    ].join('\n'),
  },
];
