// Writes art/blender/specs.json from src/sim/defs.ts so the Blender scripts use the
// game's own lengths, radii and hardpoint offsets (defs.ts stays authoritative).
// Bun (or Node >= 23) runs the TypeScript file directly.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDef } from '../../src/sim/defs.ts';
import { PALETTES } from '../../src/render/palette.ts';

const roles = ['interceptor', 'bomber', 'corvette', 'frigate', 'cruiser', 'battleship', 'station', 'mine'];
const out = {};
for (const faction of ['covenant', 'khar']) {
  for (const role of roles) {
    const d = getDef(faction, role);
    out[`${faction}_${role}`] = {
      faction, role, name: d.name, length: d.length, radius: d.radius,
      hardpoints: d.hardpoints.map((h) => ({
        name: h.name, kind: h.kind, offset: h.offset,
        weapons: (h.weapons ?? []).map((w) => w.kind),
      })),
      mounts: d.weapons.filter((w) => w.mount).map((w) => ({ kind: w.kind, mount: w.mount })),
    };
  }
}
out._palettes = PALETTES;
const file = join(dirname(fileURLToPath(import.meta.url)), 'specs.json');
writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
console.log('wrote', file);
