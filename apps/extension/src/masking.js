const SENSITIVE_TYPES = new Set(['password', 'file']);
const SENSITIVE_AUTOCOMPLETE = /\b(current-password|new-password|one-time-code|cc-[a-z-]+|account-number|card-number)\b/i;
// ponytail: heuristique par mots-clés (texte normalisé, sans accents) ; elle masque trop exprès (« passenger ») : mieux vaut cela que l'inverse.
const SENSITIVE_NAME = new RegExp(
  [
    'pass', 'pwd', 'mdp', 'contrasena', 'secret', 'token', 'jeton', 'otp', 'totp', '2fa', 'mfa',
    'cvv', 'cvc', 'csc', 'cryptogramme', 'card', 'carte', 'ccnum', 'iban', '\\brib\\b', '\\bbic\\b', 'swift',
    'credit', 'ssn', 'social[-_. ]?security', 'secu(?:rite)?[-_. ]?sociale', '\\bnir\\b', 'pin',
    '(?:api|private|secret|access)[-_. ]?key', 'cle[-_. ]?(?:api|secrete|privee|acces)',
    'security[-_. ]?code', 'auth[-_. ]?code', 'verification', 'confidentiel', 'usage[-_. ]?unique', 'clave',
  ].join('|'),
);

// Un champ sensible n'envoie jamais sa valeur hors de la page.
export function isSensitiveField(field) {
  const { type = '', autocomplete = '', name = '', id = '', label = '', hint = '' } = field ?? {};
  if (SENSITIVE_TYPES.has(String(type).toLowerCase())) return true;
  if (SENSITIVE_AUTOCOMPLETE.test(autocomplete)) return true;
  const text = `${name} ${id} ${label} ${hint}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return SENSITIVE_NAME.test(text);
}

export function recordedInput(field, value, max = 500) {
  return isSensitiveField(field) ? { masked: true } : { value: String(value ?? '').slice(0, max) };
}