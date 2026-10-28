import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colorsFromThemeXml } from './themeHints.ts';

test('les couleurs du schéma de thème PPTX sont relevées, sans doublon ni couleur système en double', () => {
  const xml = `<a:theme><a:themeElements><a:clrScheme name="Office">
    <a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>
    <a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>
    <a:accent1><a:srgbClr val="4472C4"/></a:accent1>
    <a:accent2><a:srgbClr val="ED7D31"/></a:accent2>
    <a:accent3><a:srgbClr val="4472c4"/></a:accent3>
  </a:clrScheme></a:themeElements><a:fontScheme><a:srgbClr val="123456"/></a:fontScheme></a:theme>`;
  assert.deepEqual(colorsFromThemeXml(xml), ['#000000', '#ffffff', '#4472c4', '#ed7d31']);
  assert.deepEqual(colorsFromThemeXml('<a:theme/>'), []);
});
