// Modèles proposés à l'étape consigne. Identifiants du SDK Copilot (client.listModels()).
export const MODELS = [
  { id: 'claude-haiku-5.5', name: 'Haiku 5.5' },
  { id: 'claude-sonnet-5.5', name: 'Sonnet 5.5' },
  { id: 'claude-opus-5.5', name: 'Opus 5.5' },
];
export const DEFAULT_MODEL = 'claude-sonnet-5.5';

export const isKnownModel = (id) => MODELS.some((model) => model.id === id);
