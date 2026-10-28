// Fonctions pures de l'import de thème (sans navigateur, testables sous node --test).

// Couleurs du schéma de thème d'un PPTX (ppt/theme/theme1.xml), en #rrggbb sans doublon.
export function colorsFromThemeXml(xml: string): string[] {
  const scheme = xml.match(/<a:clrScheme[\s\S]*?<\/a:clrScheme>/)?.[0] ?? '';
  const found = [...scheme.matchAll(/(?:srgbClr val|lastClr)="([0-9a-fA-F]{6})"/g)].map((m) => `#${m[1].toLowerCase()}`);
  return [...new Set(found)];
}
