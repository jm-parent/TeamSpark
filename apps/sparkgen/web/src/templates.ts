// Modèles de script proposés à l'écran de saisie. Même format que celui produit par « Améliorer avec l'IA » :
// une ligne « Thème : … » puis une ligne par scène « Scène N (durée) : titre — ce qui se passe. Animation : … »,
// ou « Scène N (durée) interactive : question. Choix : « libellé » → Scène M ; … Animation : … ».
export type Template = { id: string; label: string; description: string; script: string };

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
  {
    id: 'projet-client',
    label: 'Projet client',
    description: 'Un projet présenté selon chaque type de client',
    script: [
      'Thème : professionnel et inspirant, fond bleu nuit, accents violet électrique et vert menthe.',
      'Scène 1 (8 s) : Un projet à présenter — Léa, cheffe de projet, vient de finaliser son application de suivi énergétique et doit la présenter à des clients aux attentes très différentes. Animation : le dossier du projet s’ouvre sur son bureau, trois silhouettes de clients apparaissent autour, chacune surmontée d’un point d’interrogation.',
      'Scène 2 (10 s) : Le casse-tête — la direction veut des chiffres, l’équipe technique veut l’architecture, les utilisateurs veulent du concret : trois vidéos à monter et des semaines de travail. Animation : trois pistes de montage s’empilent, un calendrier tourne ses pages à toute vitesse et un compteur de jours s’affole.',
      'Scène 3 (10 s) : SparkGen, la solution — Léa écrit un seul script, l’IA en tire un storyboard puis une vidéo interactive où chaque client choisit son parcours. Animation : le logo SparkGen s’illumine, les lignes du script se transforment en cartes de storyboard qui se relient en arbre.',
      'Scène 4 (6 s) interactive : Quel type de client êtes-vous ? Choix : « Direction » → Scène 5 ; « Équipe technique » → Scène 6 ; « Utilisateur final » → Scène 7. Animation : trois boutons glissent depuis le bas l’un après l’autre puis pulsent doucement.',
      'Scène 5 (12 s) interactive : Version direction — retour sur investissement, coûts maîtrisés et calendrier de déploiement ; prêt à lancer le projet ? Choix : « Lancer le projet » → Scène 8 ; « Voir un autre profil » → Scène 4. Animation : un graphique de rentabilité monte en flèche, trois chiffres clés comptent jusqu’à leur valeur, puis les boutons apparaissent.',
      'Scène 6 (12 s) interactive : Version équipe technique — architecture, intégrations et sécurité des données ; prêt à lancer le projet ? Choix : « Lancer le projet » → Scène 8 ; « Voir un autre profil » → Scène 4. Animation : un schéma d’architecture se dessine bloc par bloc, des flux lumineux circulent entre les services, puis les boutons apparaissent.',
      'Scène 7 (12 s) interactive : Version utilisateur final — un quotidien simplifié, des économies visibles dès le premier mois ; prêt à lancer le projet ? Choix : « Lancer le projet » → Scène 8 ; « Voir un autre profil » → Scène 4. Animation : un téléphone affiche l’application, des notifications d’économies s’empilent avec un léger rebond, puis les boutons apparaissent.',
      'Scène 8 (8 s) : Une vidéo pour tous vos clients — avec SparkGen, Léa présente son projet à chacun en quelques minutes : écrivez votre script, SparkGen fait le reste. Animation : les trois silhouettes de clients s’illuminent ensemble, le logo SparkGen se pose au centre et le slogan s’écrit lettre par lettre.',
    ].join('\n'),
  },
];
