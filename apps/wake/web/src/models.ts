export const MODELS = [
  { id: 'claude-haiku-5.5', name: 'Haiku 5.5' },
  { id: 'claude-sonnet-5.5', name: 'Sonnet 5.5' },
  { id: 'claude-opus-5.5', name: 'Opus 5.5' },
] as const;

export type ModelId = (typeof MODELS)[number]['id'];

export const DEFAULT_MODEL: ModelId = 'claude-sonnet-5.5';
