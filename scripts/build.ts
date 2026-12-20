// Production build into dist/: Bun bundles index.html (scripts, CSS), then public/, the
// Draco decoder and the web fonts are copied next to it.
import { cp, rm } from 'node:fs/promises';
import { FONTS } from '../src/fontList';
import { DIST, DRACO, PUBLIC, ROOT, fontSource } from './paths';

await rm(DIST, { recursive: true, force: true });
const result = await Bun.build({
  entrypoints: [`${ROOT}/index.html`],
  outdir: DIST,
  minify: true,
  sourcemap: 'linked',
  publicPath: './',
  define: { 'process.env.NODE_ENV': '"production"' },
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
await cp(PUBLIC, DIST, { recursive: true });
await cp(DRACO, `${DIST}/draco`, { recursive: true });
for (const f of FONTS) await cp(fontSource(f.file)!, `${DIST}/fonts/${f.file}`);

let total = 0;
for (const o of result.outputs) total += o.size;
console.log(`built ${result.outputs.length} files (${(total / 1024).toFixed(0)} kB) + public/ + draco/ + fonts/ into dist/`);
