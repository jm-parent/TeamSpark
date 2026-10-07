export const examples = [
  {
    label: 'Google Stitch',
    image: '/examples/stitch.svg',
    filename: 'google-stitch-ratemyspec.png',
    caption: 'Aperçu illustratif de RateMySpec dans Stitch',
    duration: 30,
    fields: {
      title: 'Google Stitch — concevoir des interfaces avec l’IA',
      description: 'Google Stitch transforme une description en interfaces web ou mobiles. On peut explorer plusieurs propositions, affiner les écrans sur un canevas et exporter le résultat.',
      useCase: 'Un designer décrit un outil de revue de spécifications. Stitch génère plusieurs écrans, qu’il compare puis affine avec des instructions en langage naturel. Il sélectionne la maquette RateMySpec, vérifie son parcours et exporte le résultat pour poursuivre le développement.',
      audience: 'Designers produit, développeurs et équipes qui prototypent rapidement une interface.',
      features: 'Génération d’écrans depuis un prompt, variantes de conception, édition conversationnelle, canevas multi-écrans et export vers les outils de conception et de développement.',
      team: 'Google Labs',
      link: 'https://stitch.withgoogle.com/',
    },
  },
  {
    label: 'Google.com',
    image: '/examples/google.svg',
    filename: 'google-homepage.png',
    caption: 'Aperçu illustratif de la page Google Search',
    duration: 30,
    fields: {
      title: 'Google Search — trouver une information sur le web',
      description: 'Google Search aide chacun à trouver rapidement des pages, des images et des réponses pertinentes à partir d’une requête.',
      useCase: 'Une personne saisit une question dans la barre de recherche. Elle parcourt les résultats, ouvre une source utile puis précise sa requête ou passe à la recherche d’images pour approfondir.',
      audience: 'Grand public, étudiants, professionnels et toute personne qui recherche une information en ligne.',
      features: 'Recherche web, suggestions de requêtes, résultats classés, recherche d’images et accès aux services Google.',
      team: 'Google Search',
      link: 'https://www.google.com/',
    },
  },
  {
    label: 'Magellan',
    image: '/examples/magellan.svg',
    filename: 'magellan-homepage.png',
    caption: 'Aperçu illustratif de l’accueil Magellan',
    duration: 35,
    fields: {
      title: 'Magellan — conseil en management et technologies',
      description: 'Magellan accompagne les entreprises et les acteurs publics dans leurs transformations stratégiques, métiers et technologiques, du conseil au déploiement.',
      useCase: 'Un décideur prépare une transformation. Il découvre les expertises de conseil et de technologie, explore les domaines adaptés à son enjeu, consulte des références et des insights, puis contacte Magellan pour cadrer son projet.',
      audience: 'Directions générales, DSI, directions métiers et organisations publiques en transformation.',
      features: 'Conseil et technologies, Data et IA, cybersécurité, stratégie IT, expérience client, cloud et infrastructure, expertises sectorielles et prise de contact.',
      team: 'Magellan',
      link: 'https://www.magellangroup.eu/fr/',
    },
  },
] as const;

export const tonePresets = [
  {
    label: 'Pro / Corporate',
    preview: 'corporate',
    value: 'clean Enterprise SaaS product launch, sleek minimalist design, corporate polish, trusted B2B software presentation, calm and authoritative narration',
  },
  {
    label: 'Enfantin / Ludique',
    preview: 'playful',
    value: "playful and whimsical children's app launch, bright cheerful colors, friendly bouncy animations, fun, lighthearted and joyful storytelling",
  },
  {
    label: 'Rapide & visuel (High-Energy)',
    preview: 'high-energy',
    value: 'high-energy fast-paced tech demo, rapid-fire feature reveals, dynamic kinetic typography, punchy modern motion design, relentless momentum',
  },
  {
    label: 'Startup Hype (Rétro 2016)',
    preview: 'startup-2016',
    value: 'fake Series A launch from 2016, over-the-top startup hype, ambitious growth metrics and disruptive vision',
  },
  {
    label: 'Cyberpunk / Underground',
    preview: 'cyberpunk',
    value: 'dark cyberpunk terminal aesthetic, neon accent glows, raw developer hacker tool showcase, intense synthwave vibe',
  },
] as const;


export async function loadExampleImage(src: string, filename: string): Promise<File> {
  const response = await fetch(src);
  if (!response.ok) throw new Error('Image de l’exemple indisponible.');
  const sourceUrl = URL.createObjectURL(await response.blob());
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Image de l’exemple illisible.'));
      image.src = sourceUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Impossible de préparer l’image de l’exemple.');
    context.drawImage(image, 0, 0);
    const png = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Impossible de préparer l’image de l’exemple.')), 'image/png'),
    );
    return new File([png], filename, { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}
