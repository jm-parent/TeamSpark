export const STORYBOARD_LIMITS = {
  sceneMin: 5,
  sceneMax: 60,
  totalMax: 360,
  scenesMax: 12,
  scriptMax: 8000,
  htmlMax: 30_000,
  // Description modifiée à la main ou affinée : plus courte que le plan, pour rester lisible dans l'éditeur.
  descriptionMax: 1000,
  paletteMax: 2,
};

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nonEmpty = (v) => typeof v === 'string' && v.trim() !== '';
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const SCENE_TYPES = ['scene', 'interactive'];
// Une scène interactive propose de 2 à 4 choix, chacun menant à une sortie du graphe.
export const CHOIX_MIN = 2;
export const CHOIX_MAX = 4;
// Position d'un nœud sur le canevas de timeline (coordonnées en pixels, sans effet sur le rendu).
const isPosition = (v) => isObject(v) && Number.isFinite(v.x) && Number.isFinite(v.y);
// Zone cliquable d'un choix, en pourcentages du cadre (0-100) : position du coin haut-gauche et taille.
export const isZone = (v) =>
  isObject(v) &&
  [v.x, v.y].every((n) => Number.isFinite(n) && n >= 0 && n <= 100) &&
  [v.w, v.h].every((n) => Number.isFinite(n) && n > 0 && n <= 100);
// Vrai si les choix portent exactement ces libellés, dans cet ordre (les zones mesurées sur d'autres libellés ne s'appliquent pas).
export const sameLabels = (choix, labels) => Array.isArray(choix) && choix.length === labels.length && choix.every((c, i) => c.libelle === labels[i]);
// Palette propre à une scène : 0 (couleurs du thème) à 2 couleurs #rrggbb.
export const isPalette = (v) =>
  Array.isArray(v) && v.length <= STORYBOARD_LIMITS.paletteMax && v.every((c) => typeof c === 'string' && HEX_COLOR.test(c));

// Design du thème : chaque champ est optionnel et ne prend que les valeurs listées ici (libellés pour l'interface et les prompts).
export const DESIGN_OPTIONS = {
  typographie: { sans: 'sans-serif moderne', serif: 'serif éditorial', mono: 'monospace technique', display: 'display expressive' },
  formes: { arrondies: 'formes arrondies', angulaires: 'formes angulaires', organiques: 'formes organiques' },
  mouvement: { sobre: 'mouvement sobre', dynamique: 'mouvement dynamique', ludique: 'mouvement ludique', cinematique: 'mouvement cinématographique' },
  densite: { aeree: 'mise en page aérée', equilibree: 'mise en page équilibrée', dense: 'mise en page dense' },
};

// Phrase décrivant le design pour les prompts, ou null s'il n'est pas défini.
export function describeDesign(design) {
  if (!isObject(design)) return null;
  const parts = Object.keys(DESIGN_OPTIONS)
    .filter((key) => design[key] !== undefined)
    .map((key) => DESIGN_OPTIONS[key][design[key]]);
  return parts.length ? parts.join(', ') : null;
}

function validateDesign(design, errors) {
  if (design === undefined) return;
  if (!isObject(design)) return errors.push('theme.design doit être un objet.');
  for (const key of Object.keys(design)) {
    if (!(key in DESIGN_OPTIONS)) errors.push(`theme.design : champ inconnu « ${key} ».`);
    else if (!(design[key] in DESIGN_OPTIONS[key])) errors.push(`theme.design.${key} : valeur non reconnue.`);
  }
}

function validateTheme(theme, errors) {
  if (!isObject(theme)) return errors.push('theme doit être un objet.');
  if (!nonEmpty(theme.nom)) errors.push('theme.nom obligatoire.');
  if (!nonEmpty(theme.ambiance)) errors.push('theme.ambiance obligatoire.');
  if (!Array.isArray(theme.couleurs) || theme.couleurs.length < 1 || theme.couleurs.length > 6 || !theme.couleurs.every(nonEmpty))
    errors.push('theme.couleurs doit contenir de 1 à 6 couleurs.');
  validateDesign(theme.design, errors);
}

// Erreurs d'un thème complet (nom, ambiance, couleurs, design) ; liste vide si valide.
export function themeErrors(theme) {
  const errors = [];
  validateTheme(theme, errors);
  return errors;
}

function validateScene(scene, i, ids, errors) {
  const label = `Scène ${i + 1}`;
  if (!isObject(scene)) {
    errors.push(`${label} : objet attendu.`);
    return 0;
  }
  if (!nonEmpty(scene.id)) errors.push(`${label} : id obligatoire.`);
  else if (ids.has(scene.id)) errors.push(`${label} : id « ${scene.id} » déjà utilisé.`);
  else ids.add(scene.id);

  if (!nonEmpty(scene.titre)) errors.push(`${label} : titre obligatoire.`);
  if (!nonEmpty(scene.description)) errors.push(`${label} : description obligatoire.`);
  if (!nonEmpty(scene.animation)) errors.push(`${label} : animation obligatoire.`);

  const { sceneMin, sceneMax, htmlMax } = STORYBOARD_LIMITS;
  if (!Number.isInteger(scene.duree) || scene.duree < sceneMin || scene.duree > sceneMax)
    errors.push(`${label} : la durée doit être un entier entre ${sceneMin} et ${sceneMax} secondes.`);
  if (scene.palette !== undefined && !isPalette(scene.palette))
    errors.push(`${label} : palette doit contenir au plus ${STORYBOARD_LIMITS.paletteMax} couleurs #rrggbb.`);
  if (scene.html !== undefined && (typeof scene.html !== 'string' || scene.html.length > htmlMax))
    errors.push(`${label} : html doit être une chaîne de ${htmlMax} caractères maximum.`);

  // suivant : absent = scène suivante dans la liste, null = fin, sinon id d'une scène ou d'une sortie (vérifié plus bas).
  if (scene.suivant !== undefined && scene.suivant !== null && !nonEmpty(scene.suivant))
    errors.push(`${label} : suivant doit être un identifiant, ou null pour finir.`);
  if (scene.type !== undefined && !SCENE_TYPES.includes(scene.type)) errors.push(`${label} : type inconnu.`);
  if (scene.type === 'interactive') {
    const count = Array.isArray(scene.choix) ? scene.choix.length : 0;
    const valid = count >= CHOIX_MIN && count <= CHOIX_MAX && scene.choix.every((c) => isObject(c) && nonEmpty(c.libelle) && (c.cible === null || nonEmpty(c.cible)));
    if (!valid) errors.push(`${label} : une scène interactive a de ${CHOIX_MIN} à ${CHOIX_MAX} choix (libellé, et cible ou null si non reliée).`);
    else if (scene.choix.some((c) => c.zone !== undefined && !isZone(c.zone)))
      errors.push(`${label} : zone de bouton invalide (x, y entre 0 et 100 ; w, h entre 0 et 100, non nuls).`);
  } else if (scene.choix !== undefined) errors.push(`${label} : les choix ne concernent que les scènes interactives.`);
  if (scene.position !== undefined && !isPosition(scene.position)) errors.push(`${label} : position invalide.`);

  return Number.isFinite(scene.duree) ? scene.duree : 0;
}

function validateSorties(sorties, ids, errors) {
  if (!Array.isArray(sorties)) return errors.push('sorties doit être une liste.');
  sorties.forEach((sortie, i) => {
    const label = `Sortie ${i + 1}`;
    if (!isObject(sortie)) return errors.push(`${label} : objet attendu.`);
    if (!nonEmpty(sortie.id)) errors.push(`${label} : id obligatoire.`);
    else if (ids.has(sortie.id)) errors.push(`${label} : id « ${sortie.id} » déjà utilisé.`);
    else ids.add(sortie.id);
    if (!nonEmpty(sortie.titre)) errors.push(`${label} : titre obligatoire.`);
    if (sortie.suivant !== undefined && sortie.suivant !== null && !nonEmpty(sortie.suivant))
      errors.push(`${label} : suivant doit être un identifiant de scène, ou null pour finir.`);
    if (sortie.position !== undefined && !isPosition(sortie.position)) errors.push(`${label} : position invalide.`);
  });
}

// Chaque cible (suivant, choix) doit désigner une scène ou une sortie existante.
function validateTargets(obj, errors) {
  const known = new Set([...obj.scenes.map((s) => s.id), ...(obj.sorties ?? []).map((s) => s.id)]);
  const check = (target, label) => {
    if (nonEmpty(target) && !known.has(target)) errors.push(`${label} : cible « ${target} » introuvable.`);
  };
  obj.scenes.forEach((scene, i) => {
    if (!isObject(scene)) return;
    check(scene.suivant, `Scène ${i + 1}`);
    if (Array.isArray(scene.choix)) scene.choix.forEach((c) => isObject(c) && check(c.cible, `Scène ${i + 1}, choix`));
  });
  (obj.sorties ?? []).forEach((sortie, i) => isObject(sortie) && check(sortie.suivant, `Sortie ${i + 1}`));
}

export function validateStoryboard(obj) {
  if (!isObject(obj)) return { ok: false, errors: ['Le storyboard doit être un objet.'] };

  const errors = [];
  if (obj.version !== 2) errors.push('version doit valoir 2.');
  if (!nonEmpty(obj.script) || obj.script.length > STORYBOARD_LIMITS.scriptMax)
    errors.push(`script obligatoire, ${STORYBOARD_LIMITS.scriptMax} caractères maximum.`);
  validateTheme(obj.theme, errors);

  if (!Array.isArray(obj.scenes) || obj.scenes.length < 1 || obj.scenes.length > STORYBOARD_LIMITS.scenesMax) {
    errors.push(`scenes doit contenir de 1 à ${STORYBOARD_LIMITS.scenesMax} scènes.`);
  } else {
    const ids = new Set();
    const total = obj.scenes.reduce((sum, scene, i) => sum + validateScene(scene, i, ids, errors), 0);
    if (total > STORYBOARD_LIMITS.totalMax) errors.push(`Durée totale de ${total} s : maximum ${STORYBOARD_LIMITS.totalMax} s.`);
    if (obj.sorties !== undefined) validateSorties(obj.sorties, ids, errors);
    validateTargets(obj, errors);
  }

  return errors.length ? { ok: false, errors } : { ok: true, value: obj };
}
