export const STORYBOARD_LIMITS = {
  sceneMin: 5,
  sceneMax: 60,
  totalMax: 360,
  scenesMax: 12,
  scriptMax: 8000,
  htmlMax: 30_000,
};

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nonEmpty = (v) => typeof v === 'string' && v.trim() !== '';

function validateTheme(theme, errors) {
  if (!isObject(theme)) return errors.push('theme doit être un objet.');
  if (!nonEmpty(theme.nom)) errors.push('theme.nom obligatoire.');
  if (!nonEmpty(theme.ambiance)) errors.push('theme.ambiance obligatoire.');
  if (!Array.isArray(theme.couleurs) || theme.couleurs.length < 1 || theme.couleurs.length > 6 || !theme.couleurs.every(nonEmpty))
    errors.push('theme.couleurs doit contenir de 1 à 6 couleurs.');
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
  if (scene.html !== undefined && (typeof scene.html !== 'string' || scene.html.length > htmlMax))
    errors.push(`${label} : html doit être une chaîne de ${htmlMax} caractères maximum.`);

  return Number.isFinite(scene.duree) ? scene.duree : 0;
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
  }

  return errors.length ? { ok: false, errors } : { ok: true, value: obj };
}
