// Checks the Blender-exported ship models against the game data: hardpoint empties
// sit exactly at the defs.ts offsets, engines exist, materials use the names the game
// tints, and the hull fits the unit's length and radius.
import { describe, expect, it } from 'vitest';
import { getDef, type FactionId, type Role } from '../sim/defs';

// node:fs without pulling Node's global types into the browser tsconfig
interface Fs {
  readFileSync(p: URL): Uint8Array;
  existsSync(p: URL): boolean;
}
const fsName = 'node:fs';
const { readFileSync, existsSync } = (await import(/* @vite-ignore */ fsName)) as Fs;
const DIR = new URL('../../public/models/', import.meta.url);
const join = (_dir: URL, file: string) => new URL(file, DIR);
const text = (f: URL) => new TextDecoder().decode(readFileSync(f));
const MATS = new Set(['hull', 'accent', 'dark', 'team', 'glow', 'window']);
const BUDGET: Record<Role, number> = {
  interceptor: 1500, bomber: 1500, corvette: 5000, frigate: 12000, cruiser: 25000, battleship: 35000, station: 45000, mine: 8000,
};

interface GltfNode {
  name?: string;
  children?: number[];
  mesh?: number;
  translation?: [number, number, number];
  extras?: Record<string, unknown>;
}
interface Gltf {
  nodes: GltfNode[];
  meshes: { primitives: { attributes: Record<string, number>; material?: number }[] }[];
  materials: { name: string }[];
  accessors: { min?: number[]; max?: number[] }[];
}

function readGlb(file: URL): Gltf {
  const b = readFileSync(file);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  expect(dv.getUint32(0, true)).toBe(0x46546c67); // 'glTF'
  const len = dv.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + len))) as Gltf;
}

const manifest = existsSync(join(DIR, 'manifest.json'))
  ? (JSON.parse(text(join(DIR, 'manifest.json'))) as { models: string[] })
  : { models: [] };
const stats = existsSync(join(DIR, 'stats.json'))
  ? (JSON.parse(text(join(DIR, 'stats.json'))) as Record<string, { triangles: number }>)
  : {};

describe('ship GLBs', () => {
  it('has a manifest', () => {
    expect(manifest.models.length).toBeGreaterThan(0);
  });

  for (const key of manifest.models) {
    const [faction, role] = key.split('_') as [FactionId, Role];
    describe(key, () => {
      const def = getDef(faction, role);
      const g = readGlb(join(DIR, `${key}.glb`));
      // world transforms (translations only: the exporter writes no rotation/scale here)
      const world = new Map<number, [number, number, number]>();
      const walk = (i: number, p: [number, number, number]) => {
        const t = g.nodes[i].translation ?? [0, 0, 0];
        const w: [number, number, number] = [p[0] + t[0], p[1] + t[1], p[2] + t[2]];
        world.set(i, w);
        for (const c of g.nodes[i].children ?? []) walk(c, w);
      };
      const rootIdx = g.nodes.findIndex((n) => n.name === key);

      it('has a root node named after the unit', () => {
        expect(rootIdx).toBeGreaterThanOrEqual(0);
        walk(rootIdx, [0, 0, 0]);
      });

      it('puts every hardpoint empty at its defs.ts offset', () => {
        walk(rootIdx, [0, 0, 0]);
        def.hardpoints.forEach((h, i) => {
          const idx = g.nodes.findIndex((n) => n.name === `hp_${i}_${h.kind}`);
          expect(idx, `hp_${i}_${h.kind}`).toBeGreaterThanOrEqual(0);
          const [x, , z] = world.get(idx)!;
          expect(x).toBeCloseTo(h.offset[0], 2);
          expect(z).toBeCloseTo(h.offset[1], 2);
          expect(g.nodes[idx].children?.length ?? 0, `hp_${i} has a visual`).toBeGreaterThan(0);
        });
      });

      it('has engine glow anchors with sizes', () => {
        const engines = g.nodes.filter((n) => /^engine_\d+$/.test(n.name ?? ''));
        if (role !== 'station' && role !== 'mine') expect(engines.length).toBeGreaterThan(0);
        for (const e of engines) expect(typeof e.extras?.size).toBe('number');
      });

      it('uses only the material names the game knows', () => {
        for (const m of g.materials) expect(MATS.has(m.name), m.name).toBe(true);
      });

      it('fits the unit length and radius', () => {
        walk(rootIdx, [0, 0, 0]);
        let minX = Infinity, maxX = -Infinity, maxR = 0;
        g.nodes.forEach((n, i) => {
          if (n.mesh === undefined) return;
          const o = world.get(i) ?? [0, 0, 0];
          for (const p of g.meshes[n.mesh].primitives) {
            const a = g.accessors[p.attributes.POSITION];
            minX = Math.min(minX, a.min![0] + o[0]);
            maxX = Math.max(maxX, a.max![0] + o[0]);
            maxR = Math.max(maxR, Math.abs(a.min![2] + o[2]), Math.abs(a.max![2] + o[2]));
          }
        });
        const half = def.length / 2;
        expect(maxX).toBeLessThanOrEqual(half * 1.08);
        expect(minX).toBeGreaterThanOrEqual(-half * 1.12);
        expect(maxX - minX).toBeGreaterThanOrEqual(def.length * 0.9);
        expect(maxR).toBeLessThanOrEqual(def.radius);
      });

      it('stays inside the triangle budget', () => {
        expect(stats[key]?.triangles ?? Infinity).toBeLessThanOrEqual(BUDGET[role]);
      });
    });
  }
});
