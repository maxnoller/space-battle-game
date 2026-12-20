import { resolve, sep } from 'node:path';
import { FONTS } from '../src/fontList';

export const ROOT = resolve(import.meta.dir, '..');
export const PUBLIC = resolve(ROOT, 'public');
export const DIST = resolve(ROOT, 'dist');
/** three's glTF-only Draco decoder, served at /draco/ (three locates it via import.meta.url, which Bun doesn't bundle) */
export const DRACO = resolve(ROOT, 'node_modules/three/examples/jsm/libs/draco/gltf');

/** Where a web font listed in src/fontList.ts lives in node_modules (served/copied as fonts/<file>). */
export function fontSource(file: string): string | null {
  const f = FONTS.find((x) => x.file === file);
  return f ? resolve(ROOT, 'node_modules/@fontsource', f.pkg, 'files', f.file) : null;
}

/** `dir` + url path, or null if the path tries to climb out of `dir`. */
export function inside(dir: string, urlPath: string): string | null {
  const p = resolve(dir, '.' + urlPath);
  return p === dir || p.startsWith(dir + sep) ? p : null;
}
