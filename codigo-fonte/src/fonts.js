import b400 from '@fontsource/barlow/files/barlow-latin-400-normal.woff2';
import b500 from '@fontsource/barlow/files/barlow-latin-500-normal.woff2';
import b600 from '@fontsource/barlow/files/barlow-latin-600-normal.woff2';
import c500 from '@fontsource/barlow-condensed/files/barlow-condensed-latin-500-normal.woff2';
import c600 from '@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2';
import c700 from '@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2';
const face = (fam, w, url) => `@font-face{font-family:'${fam}';font-weight:${w};font-display:swap;src:url(${url}) format('woff2');}`;
export const FONT_CSS = [face('Barlow', 400, b400), face('Barlow', 500, b500), face('Barlow', 600, b600), face('Barlow Condensed', 500, c500), face('Barlow Condensed', 600, c600), face('Barlow Condensed', 700, c700)].join('');
export function installFonts() { const s = document.createElement('style'); s.textContent = FONT_CSS; document.head.appendChild(s); }
export async function fontsReady() {
  await Promise.all(['400 16px Barlow', '600 16px Barlow', '600 16px "Barlow Condensed"', '700 16px "Barlow Condensed"'].map((f) => document.fonts.load(f, 'Adequação 2A')));
}
