const SENSITIVE_TYPES = new Set(['password', 'file']);
const SENSITIVE_AUTOCOMPLETE = /\b(current-password|new-password|one-time-code|cc-[a-z-]+|account-number|card-number)\b/i;
// ponytail: heuristique par mots-clés, elle masque parfois trop (« passenger ») : mieux vaut cela que l'inverse.
const SENSITIVE_NAME = /pass(word|wd)?|pwd|secret|token|otp|2fa|mfa|cvv|cvc|iban|\bbic\b|card|ssn|credit|\bpin\b|api[-_ ]?key/i;

// Un champ sensible n'envoie jamais sa valeur hors de la page.
export function isSensitiveField({ type = '', autocomplete = '', name = '', id = '', label = '' } = {}) {
  if (SENSITIVE_TYPES.has(String(type).toLowerCase())) return true;
  if (SENSITIVE_AUTOCOMPLETE.test(autocomplete)) return true;
  return SENSITIVE_NAME.test(`${name} ${id} ${label}`);
}

export function recordedInput(field, value, max = 500) {
  return isSensitiveField(field) ? { masked: true } : { value: String(value ?? '').slice(0, max) };
}