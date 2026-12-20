import { FONTS } from './fontList';

// Registered from code rather than CSS: Bun's bundler would inline every subset of every
// weight into the stylesheet as base64. Text renders in the fallback font until these land.
for (const f of FONTS) {
  const face = new FontFace(f.family, `url(fonts/${f.file}) format('woff2')`, { weight: f.weight, style: 'normal', display: 'swap' });
  document.fonts.add(face);
  face.load().catch(() => {});
}
