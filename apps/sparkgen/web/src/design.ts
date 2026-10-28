// Miroir de DESIGN_OPTIONS (server/storyboard.mjs) : les valeurs sont celles que le serveur accepte, le serveur reste la référence.
export const DESIGN_FIELDS = {
  typographie: { label: 'Typographie', options: { sans: 'Sans-serif', serif: 'Serif', mono: 'Monospace', display: 'Display' } },
  formes: { label: 'Formes', options: { arrondies: 'Arrondies', angulaires: 'Angulaires', organiques: 'Organiques' } },
  mouvement: { label: 'Mouvement', options: { sobre: 'Sobre', dynamique: 'Dynamique', ludique: 'Ludique', cinematique: 'Cinématographique' } },
  densite: { label: 'Densité', options: { aeree: 'Aérée', equilibree: 'Équilibrée', dense: 'Dense' } },
} as const;

export type DesignField = keyof typeof DESIGN_FIELDS;

export type ThemeDesign = Partial<Record<DesignField, string>>;
