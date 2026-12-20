import type { MapDef } from './map';
import { Rng } from './math';

/** One asteroid inside a field. Shared by the sim (small craft dodge it) and the renderer (draws it). */
export interface Rock {
  x: number;
  y: number;
  /** Height of the rock's centre above/below the battle plane (visual only). */
  alt: number;
  /** Visual scale of the rock mesh (unit icosphere). */
  scale: number;
  /** Collision radius; 0 for pebbles small craft simply fly over. */
  r: number;
}

/** Rocks smaller than this are visual clutter only. */
const SOLID_SCALE = 2.2;

const cache = new WeakMap<MapDef, Rock[][]>();

/** Deterministic rock layout for every asteroid field of a map (same rocks in every match). */
export function fieldRocks(map: MapDef): Rock[][] {
  let out = cache.get(map);
  if (out) return out;
  out = map.asteroids.map((f, i) => {
    const rng = new Rng(9001 + i * 7919);
    const count = Math.round(f.r * 0.8);
    const rocks: Rock[] = [];
    for (let k = 0; k < count; k++) {
      const a = rng.next() * Math.PI * 2;
      const d = Math.sqrt(rng.next()) * f.r;
      const big = rng.next() < 0.07;
      const scale = big ? 7 + rng.next() * 6 : 1.5 + rng.next() * rng.next() * 4.5;
      rocks.push({
        x: f.x + Math.cos(a) * d,
        y: f.y + Math.sin(a) * d,
        alt: -6 + (rng.next() - 0.5) * 22,
        scale,
        // displaced, stretched icosphere: allow a little extra
        r: scale >= SOLID_SCALE ? scale * 1.25 : 0,
      });
    }
    return rocks;
  });
  cache.set(map, out);
  return out;
}
