/**
 * Web fonts (Latin subset, woff2 only). Shared by the game (src/fonts.ts) and by the
 * dev server and build, which serve/copy them from node_modules/@fontsource to fonts/.
 */
export const FONTS = [
  { family: 'Rajdhani', weight: '500', pkg: 'rajdhani', file: 'rajdhani-latin-500-normal.woff2' },
  { family: 'Rajdhani', weight: '600', pkg: 'rajdhani', file: 'rajdhani-latin-600-normal.woff2' },
  { family: 'Rajdhani', weight: '700', pkg: 'rajdhani', file: 'rajdhani-latin-700-normal.woff2' },
  { family: 'Share Tech Mono', weight: '400', pkg: 'share-tech-mono', file: 'share-tech-mono-latin-400-normal.woff2' },
] as const;
