export const STORYBOARD_LIMITS = { sceneMin: 5, sceneMax: 60, totalMax: 360 };

const STATUSES = ['draft', 'validated'];
const VISUAL_TYPES = ['image', 'texte', 'aucun'];

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const nonEmpty = (v) => typeof v === 'string' && v.trim() !== '';

function validateOptions(options, errors) {
  if (!isObject(options)) {
    errors.push('options doit être un objet.');
    return;
  }
  if (typeof options.ton !== 'string') errors.push('options.ton doit être une chaîne.');
  if (typeof options.langue !== 'string') errors.push('options.langue doit être une chaîne.');
  if (typeof options.logo !== 'string') errors.push('options.logo doit être une chaîne.');
  if (!Number.isInteger(options.imageUsage) || options.imageUsage < 0 || options.imageUsage > 100)
    errors.push('options.imageUsage doit être un entier entre 0 et 100.');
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
  if (!nonEmpty(scene.message)) errors.push(`${label} : message obligatoire.`);
  if (typeof scene.texte_ecran !== 'string') errors.push(`${label} : texte_ecran doit être une chaîne.`);

  const { sceneMin, sceneMax } = STORYBOARD_LIMITS;
  if (!Number.isInteger(scene.duree) || scene.duree < sceneMin || scene.duree > sceneMax)
    errors.push(`${label} : la durée doit être un entier entre ${sceneMin} et ${sceneMax} secondes.`);

  if (!isObject(scene.visuel) || !VISUAL_TYPES.includes(scene.visuel.type))
    errors.push(`${label} : visuel.type doit être image, texte ou aucun.`);
  else if (scene.visuel.source !== undefined && typeof scene.visuel.source !== 'string')
    errors.push(`${label} : visuel.source doit être une chaîne.`);

  return Number.isFinite(scene.duree) ? scene.duree : 0;
}

export function validateStoryboard(obj) {
  if (!isObject(obj)) return { ok: false, errors: ['Le storyboard doit être un objet.'] };

  const errors = [];
  if (obj.version !== 1) errors.push('version doit valoir 1.');
  if (!STATUSES.includes(obj.status)) errors.push('status doit être « draft » ou « validated ».');
  validateOptions(obj.options, errors);

  if (!Array.isArray(obj.scenes)) {
    errors.push('scenes doit être un tableau.');
  } else {
    const ids = new Set();
    const total = obj.scenes.reduce((sum, scene, i) => sum + validateScene(scene, i, ids, errors), 0);
    if (total > STORYBOARD_LIMITS.totalMax)
      errors.push(`Durée totale de ${total} s : maximum ${STORYBOARD_LIMITS.totalMax} s.`);
  }

  return errors.length ? { ok: false, errors } : { ok: true, value: obj };
}

export function applyEdit(storyboard, edit) {
  if (storyboard.status === 'validated') throw new Error('Storyboard validé : modification refusée.');

  const next = structuredClone(storyboard);
  const scenes = next.scenes;
  const indexOf = (id) => {
    const i = scenes.findIndex((s) => s.id === id);
    if (i < 0) throw new Error(`Scène introuvable : ${id}.`);
    return i;
  };

  switch (edit?.type) {
    case 'add': {
      if (!isObject(edit.scene)) throw new Error('Scène à ajouter manquante.');
      const index = edit.index ?? scenes.length;
      if (!Number.isInteger(index) || index < 0 || index > scenes.length)
        throw new Error(`Position d'insertion invalide : ${index}.`);
      scenes.splice(index, 0, structuredClone(edit.scene));
      break;
    }
    case 'remove':
      scenes.splice(indexOf(edit.id), 1);
      break;
    case 'move': {
      const from = indexOf(edit.id);
      if (!Number.isInteger(edit.to) || edit.to < 0 || edit.to >= scenes.length)
        throw new Error(`Position cible invalide : ${edit.to}.`);
      // `to` est l'index final de la scène, une fois retirée de sa position d'origine.
      const [scene] = scenes.splice(from, 1);
      scenes.splice(edit.to, 0, scene);
      break;
    }
    case 'update': {
      const i = indexOf(edit.id);
      if (!isObject(edit.patch)) throw new Error('Modification de scène manquante.');
      scenes[i] = { ...scenes[i], ...edit.patch };
      break;
    }
    default:
      throw new Error(`Type de modification inconnu : ${edit?.type}.`);
  }

  const result = validateStoryboard(next);
  if (!result.ok) throw new Error(`Modification refusée : ${result.errors.join(' ')}`);
  return result.value;
}
