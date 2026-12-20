import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { FactionId, HardpointDef, Role, UnitDef } from '../sim/defs';
import { PALETTES, makeGlowTexture, makeHullTextures } from './palette';
import { shipTemplate, shipTextures } from './shipAssets';

type MatKey = 'hull' | 'dark' | 'accent' | 'glow';
/** Material names used by the Blender-built GLBs (art/blender/shipkit.py MATS). */
type GlbMatKey = 'hull' | 'accent' | 'dark' | 'team' | 'glow' | 'window';
const GLB_MATS: GlbMatKey[] = ['hull', 'accent', 'dark', 'team', 'glow', 'window'];
const HP_NODE = /^hp_(\d+)_(weapon|shield|engine|hangar)$/;
const ENGINE_NODE = /^engine_(\d+)$/;
type Pt = [number, number];

interface Part {
  geo: THREE.BufferGeometry;
  mat: MatKey;
}

interface Blueprint {
  parts: Part[];
  engines: { x: number; y: number; z: number; s: number }[];
  /** Height of the main deck where hardpoints sit. */
  deck: number;
  halfWidth: number;
  halfHeight: number;
}

export interface ModelInstance {
  group: THREE.Group;
  /** One object per hardpoint (index-aligned with UnitDef.hardpoints), null if no visual. */
  hardpoints: (THREE.Object3D | null)[];
  engines: THREE.Sprite[];
  engineBase: number[];
  halfWidth: number;
  halfHeight: number;
}

// ---------- geometry helpers ----------

function mirror(half: Pt[]): Pt[] {
  const back = half.slice(1, -1).reverse().map(([x, z]) => [x, -z] as Pt);
  return [...half, ...back];
}

function extrude(pts: Pt[], depth: number, y = 0, bevel = depth * 0.18): THREE.BufferGeometry {
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel * 0.7,
    bevelSegments: 1,
    curveSegments: 6,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, rotY = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function cyl(rt: number, rb: number, h: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y', seg = 12): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function sphere(r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, seg = 14): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, seg, Math.max(6, seg / 2));
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

function torus(R: number, r: number, y: number): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(R, r, 10, 48);
  g.rotateX(Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

function merge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const norm = geos.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    // keep only the attributes every primitive shares
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') n.deleteAttribute(k);
    return n;
  });
  const m = mergeGeometries(norm, false);
  if (!m) throw new Error('merge failed');
  return m;
}

/** Random greebles scattered on a deck area (deterministic per seed). */
function greebles(seed: number, n: number, xr: [number, number], zr: number, y: number, size: number): THREE.BufferGeometry[] {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const x = xr[0] + (xr[1] - xr[0]) * rnd();
    const z = (rnd() * 2 - 1) * zr;
    const w = size * (0.4 + rnd());
    const h = size * (0.2 + rnd() * 0.6);
    const d = size * (0.4 + rnd());
    out.push(box(w, h, d, x, y + h / 2, z));
  }
  return out;
}

// ---------- blueprints ----------

function covenant(role: Role): Blueprint {
  switch (role) {
    case 'interceptor': {
      const hull = mirror([[2.2, 0], [0.8, 0.35], [-0.6, 0.45], [-1.0, 1.7], [-1.9, 1.7], [-1.6, 0.45], [-1.9, 0]]);
      return {
        parts: [
          { geo: extrude(hull, 0.35, -0.17, 0.08), mat: 'hull' },
          { geo: sphere(0.35, 0.5, 0.25, 0, 1.6, 0.7, 0.8, 8), mat: 'accent' },
          { geo: box(1.8, 0.25, 0.18, -1.4, 0, 1.7), mat: 'dark' },
          { geo: box(1.8, 0.25, 0.18, -1.4, 0, -1.7), mat: 'dark' },
        ],
        engines: [{ x: -2.0, y: 0, z: 0, s: 1.6 }],
        deck: 0.3, halfWidth: 1.8, halfHeight: 0.5,
      };
    }
    case 'bomber': {
      const hull = mirror([[2.6, 0], [1.6, 0.7], [0, 0.9], [-0.6, 2.1], [-2.5, 2.1], [-2.3, 0.7], [-2.6, 0]]);
      return {
        parts: [
          { geo: extrude(hull, 0.7, -0.35, 0.12), mat: 'hull' },
          { geo: sphere(0.45, 1.0, 0.4, 0, 1.5, 0.8, 0.9, 8), mat: 'accent' },
          { geo: cyl(0.35, 0.35, 2.2, -1.2, 0, 1.4, 'x', 8), mat: 'dark' },
          { geo: cyl(0.35, 0.35, 2.2, -1.2, 0, -1.4, 'x', 8), mat: 'dark' },
        ],
        engines: [{ x: -2.5, y: 0, z: 1.4, s: 1.5 }, { x: -2.5, y: 0, z: -1.4, s: 1.5 }],
        deck: 0.5, halfWidth: 2.2, halfHeight: 0.6,
      };
    }
    case 'corvette': {
      const hull = mirror([[8, 0], [5, 1.4], [-6, 1.8], [-8, 1.6], [-8, 0]]);
      return {
        parts: [
          { geo: extrude(hull, 2.0, -1.0, 0.35), mat: 'hull' },
          { geo: extrude(mirror([[3, 0], [1, 0.9], [-4, 1.1], [-4, 0]]), 1.0, 1.0, 0.2), mat: 'hull' },
          { geo: cyl(0.9, 0.9, 6, -5.5, -0.2, 2.6, 'x', 10), mat: 'dark' },
          { geo: cyl(0.9, 0.9, 6, -5.5, -0.2, -2.6, 'x', 10), mat: 'dark' },
          { geo: box(2, 0.3, 1.6, -5, -0.2, 2), mat: 'accent' },
          { geo: box(2, 0.3, 1.6, -5, -0.2, -2), mat: 'accent' },
          ...greebles(11, 6, [-5, 2], 1, 1.0, 0.6).map((geo) => ({ geo, mat: 'dark' as MatKey })),
        ],
        engines: [{ x: -8.6, y: -0.2, z: 2.6, s: 3.2 }, { x: -8.6, y: -0.2, z: -2.6, s: 3.2 }, { x: -8.4, y: 0, z: 0, s: 2.2 }],
        deck: 1.2, halfWidth: 3.5, halfHeight: 1.8,
      };
    }
    case 'frigate': {
      const hull = mirror([[17, 0], [11, 3], [6, 4.5], [-14, 4.5], [-17, 3.5], [-17, 0]]);
      return {
        parts: [
          { geo: extrude(hull, 3.6, -1.8, 0.5), mat: 'hull' },
          { geo: extrude(mirror([[6, 0], [2, 2.4], [-10, 2.8], [-12, 2], [-12, 0]]), 1.6, 1.8, 0.3), mat: 'hull' },
          { geo: box(3, 3.2, 3.6, -9, 4.6, 0), mat: 'hull' },
          { geo: box(3.4, 0.6, 5.5, -9, 6.4, 0), mat: 'accent' },
          { geo: box(30, 0.6, 9.4, -1, -1.6, 0), mat: 'accent' },
          ...greebles(23, 18, [-12, 12], 3.4, 1.8, 0.9).map((geo) => ({ geo, mat: 'dark' as MatKey })),
        ],
        engines: [
          { x: -17.8, y: 0, z: 2.2, s: 4.5 }, { x: -17.8, y: 0, z: -2.2, s: 4.5 }, { x: -17.6, y: 1.8, z: 0, s: 3.2 },
        ],
        deck: 1.8, halfWidth: 5.5, halfHeight: 4,
      };
    }
    case 'cruiser': {
      const hull = mirror([[35, 0], [26, 6], [17, 9], [-30, 9], [-35, 7], [-35, 0]]);
      return {
        parts: [
          { geo: extrude(hull, 6.5, -3.2, 0.9), mat: 'hull' },
          { geo: extrude(mirror([[20, 0], [12, 4.5], [-24, 6], [-28, 4], [-28, 0]]), 2.6, 3.3, 0.5), mat: 'hull' },
          { geo: box(8, 4, 13, 12, 0, 10), mat: 'hull' },
          { geo: box(8, 4, 13, 12, 0, -10), mat: 'hull' },
          { geo: box(7, 6, 6, -22, 8, 0), mat: 'hull' },
          { geo: box(8, 1, 11, -22, 11.2, 0), mat: 'accent' },
          { geo: cyl(0.25, 0.25, 6, -20, 14, 2.5), mat: 'dark' },
          { geo: box(62, 1, 17, -2, -3, 0), mat: 'accent' },
          ...greebles(37, 40, [-26, 26], 6.5, 3.3, 1.6).map((geo) => ({ geo, mat: 'dark' as MatKey })),
        ],
        engines: [
          { x: -36, y: 0, z: 5, s: 7 }, { x: -36, y: 0, z: -5, s: 7 }, { x: -36, y: 0, z: 0, s: 6 },
          { x: -35.5, y: 3.5, z: 2.5, s: 4 }, { x: -35.5, y: 3.5, z: -2.5, s: 4 },
        ],
        deck: 3.3, halfWidth: 14, halfHeight: 8,
      };
    }
    case 'battleship': {
      const hull = mirror([[55, 0], [42, 9], [30, 14], [-45, 14], [-55, 10], [-55, 0]]);
      return {
        parts: [
          { geo: extrude(hull, 9, -4.5, 1.2), mat: 'hull' },
          { geo: extrude(mirror([[34, 0], [22, 7], [-38, 9.5], [-44, 6], [-44, 0]]), 3.5, 4.6, 0.6), mat: 'hull' },
          { geo: extrude(mirror([[10, 0], [4, 4], [-30, 5], [-34, 3], [-34, 0]]), 3, 8.6, 0.5), mat: 'hull' },
          { geo: box(10, 4.6, 12, 30, 0, 14), mat: 'hull' },
          { geo: box(10, 4.6, 12, 30, 0, -14), mat: 'hull' },
          { geo: box(10, 4.6, 14, 0, 0, 17), mat: 'hull' },
          { geo: box(10, 4.6, 14, 0, 0, -17), mat: 'hull' },
          { geo: box(10, 9, 9, -36, 13, 0), mat: 'hull' },
          { geo: box(12, 1.4, 16, -36, 18, 0), mat: 'accent' },
          { geo: cyl(0.4, 0.4, 9, -34, 22, 3), mat: 'dark' },
          { geo: cyl(0.4, 0.4, 7, -38, 21, -3), mat: 'dark' },
          { geo: box(98, 1.4, 27, -4, -4.4, 0), mat: 'accent' },
          ...greebles(53, 70, [-42, 40], 10, 4.6, 2.2).map((geo) => ({ geo, mat: 'dark' as MatKey })),
        ],
        engines: [
          { x: -56, y: 0, z: 10, s: 10 }, { x: -56, y: 0, z: -10, s: 10 }, { x: -56, y: 0, z: 3.5, s: 8 },
          { x: -56, y: 0, z: -3.5, s: 8 }, { x: -55.5, y: 5, z: 0, s: 6 },
        ],
        deck: 4.6, halfWidth: 21, halfHeight: 12,
      };
    }
    case 'station': {
      const spokes: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 4; i++) spokes.push(box(88, 3, 4, 0, 0, 0, (i * Math.PI) / 4));
      return {
        parts: [
          { geo: cyl(16, 20, 22, 0, 0, 0, 'y', 24), mat: 'hull' },
          { geo: cyl(10, 16, 10, 0, 16, 0, 'y', 24), mat: 'hull' },
          { geo: cyl(20, 12, 12, 0, -17, 0, 'y', 24), mat: 'hull' },
          { geo: torus(44, 4.5, 0), mat: 'hull' },
          { geo: torus(44, 5.2, 0).scale(1, 0.35, 1), mat: 'accent' },
          { geo: torus(22, 1.5, 6), mat: 'accent' },
          ...spokes.map((geo) => ({ geo, mat: 'dark' as MatKey })),
          { geo: cyl(1, 1, 24, 0, 30, 0), mat: 'dark' },
          ...greebles(71, 30, [-14, 14], 14, 11, 2).map((geo) => ({ geo, mat: 'dark' as MatKey })),
        ],
        engines: [{ x: 0, y: 42, z: 0, s: 6 }, { x: 0, y: -24, z: 0, s: 14 }],
        deck: 4.5, halfWidth: 50, halfHeight: 20,
      };
    }
    case 'mine':
      return mineBlueprint();
  }
}

function khar(role: Role): Blueprint {
  switch (role) {
    case 'interceptor': {
      const hull = mirror([[1.6, 0], [0.4, 0.5], [1.5, 1.9], [0.6, 2.0], [-1.5, 0.8], [-1.9, 0]]);
      return {
        parts: [
          { geo: extrude(hull, 0.3, -0.15, 0.07), mat: 'hull' },
          { geo: sphere(0.45, 0.0, 0.2, 0, 1.6, 0.8, 0.9, 8), mat: 'accent' },
        ],
        engines: [{ x: -1.9, y: 0, z: 0, s: 1.6 }],
        deck: 0.3, halfWidth: 2, halfHeight: 0.5,
      };
    }
    case 'bomber': {
      const hull = mirror([[2.0, 0], [1.0, 0.9], [1.8, 2.2], [0.6, 2.4], [-2.5, 1.2], [-2.6, 0]]);
      return {
        parts: [
          { geo: extrude(hull, 0.6, -0.3, 0.12), mat: 'hull' },
          { geo: sphere(0.6, 0.2, 0.35, 0, 1.8, 0.9, 1, 8), mat: 'accent' },
          { geo: cyl(0.3, 0.4, 2.2, -1.2, -0.1, 1.0, 'x', 8), mat: 'dark' },
          { geo: cyl(0.3, 0.4, 2.2, -1.2, -0.1, -1.0, 'x', 8), mat: 'dark' },
        ],
        engines: [{ x: -2.6, y: 0, z: 1.0, s: 1.5 }, { x: -2.6, y: 0, z: -1.0, s: 1.5 }],
        deck: 0.4, halfWidth: 2.4, halfHeight: 0.6,
      };
    }
    case 'corvette': {
      const hull = mirror([[8.5, 0], [2, 1.1], [-3, 1.3], [-6, 3.2], [-8, 3.2], [-6.5, 1.1], [-8, 0]]);
      return {
        parts: [
          { geo: extrude(hull, 1.8, -0.9, 0.35), mat: 'hull' },
          { geo: extrude(mirror([[5, 0], [0, 0.6], [-6, 0.6], [-6, 0]]), 1.4, 0.9, 0.25), mat: 'accent' },
          { geo: box(3, 2.6, 0.4, -6.5, 0.8, 2.6), mat: 'dark' },
          { geo: box(3, 2.6, 0.4, -6.5, 0.8, -2.6), mat: 'dark' },
        ],
        engines: [{ x: -8.4, y: 0, z: 0, s: 3.4 }, { x: -7.6, y: 0, z: 2.6, s: 2 }, { x: -7.6, y: 0, z: -2.6, s: 2 }],
        deck: 1.0, halfWidth: 3.6, halfHeight: 1.8,
      };
    }
    case 'frigate': {
      const hull = mirror([[12, 0], [17, 2.5], [14, 4.2], [4, 5], [-10, 6], [-15, 5], [-17, 2], [-17, 0]]);
      return {
        parts: [
          { geo: extrude(hull, 3.2, -1.6, 0.6), mat: 'hull' },
          { geo: extrude(mirror([[13, 0], [6, 1.2], [-14, 1.6], [-16, 0]]), 3.4, 1.6, 0.4), mat: 'accent' },
          { geo: extrude(mirror([[-4, 0], [-8, 4], [-16, 7.5], [-14, 3], [-15, 0]]), 0.8, 0.3, 0.2), mat: 'dark' },
          ...greebles(29, 14, [-12, 10], 3.6, 1.6, 0.8).map((geo) => ({ geo, mat: 'dark' as MatKey })),
        ],
        engines: [{ x: -17.6, y: 0, z: 1.2, s: 4.8 }, { x: -17.6, y: 0, z: -1.2, s: 4.8 }, { x: -15.5, y: 0, z: 4.5, s: 3 }, { x: -15.5, y: 0, z: -4.5, s: 3 }],
        deck: 1.6, halfWidth: 6, halfHeight: 4,
      };
    }
    case 'cruiser': {
      const hull = mirror([[24, 0], [35, 6], [30, 10], [10, 12], [-15, 16], [-30, 14], [-35, 6], [-35, 0]]);
      return {
        parts: [
          { geo: extrude(hull, 6, -3, 1.0), mat: 'hull' },
          { geo: extrude(mirror([[26, 0], [14, 2.6], [-28, 3.4], [-33, 0]]), 5, 3, 0.8), mat: 'accent' },
          { geo: extrude(mirror([[0, 0], [-6, 7], [-24, 18], [-20, 8], [-30, 0]]), 1.4, 2.2, 0.3), mat: 'dark' },
          { geo: extrude(mirror([[-14, 0], [-20, 2], [-28, 2], [-28, 0]]), 6, 8, 0.6), mat: 'hull' },
          ...greebles(41, 36, [-28, 24], 9, 3, 1.6).map((geo) => ({ geo, mat: 'dark' as MatKey })),
        ],
        engines: [
          { x: -36, y: 0, z: 3, s: 8 }, { x: -36, y: 0, z: -3, s: 8 }, { x: -31, y: 0, z: 12, s: 5 }, { x: -31, y: 0, z: -12, s: 5 },
        ],
        deck: 3.0, halfWidth: 16, halfHeight: 8,
      };
    }
    case 'battleship': {
      const hull = mirror([[36, 0], [55, 10], [46, 16], [15, 19], [-25, 24], [-48, 20], [-55, 8], [-55, 0]]);
      return {
        parts: [
          { geo: extrude(hull, 8.5, -4.2, 1.4), mat: 'hull' },
          { geo: extrude(mirror([[40, 0], [20, 4], [-44, 5], [-52, 0]]), 7, 4.2, 1), mat: 'accent' },
          { geo: extrude(mirror([[6, 0], [-4, 11], [-30, 30], [-28, 14], [-46, 0]]), 1.8, 3.2, 0.4), mat: 'dark' },
          { geo: extrude(mirror([[-20, 0], [-28, 3], [-42, 3], [-42, 0]]), 10, 11, 0.8), mat: 'hull' },
          { geo: extrude(mirror([[-24, 0], [-30, 1.5], [-38, 1.5], [-38, 0]]), 4, 21, 0.4), mat: 'accent' },
          ...greebles(59, 60, [-44, 34], 14, 4.2, 2.3).map((geo) => ({ geo, mat: 'dark' as MatKey })),
        ],
        engines: [
          { x: -56, y: 0, z: 4, s: 11 }, { x: -56, y: 0, z: -4, s: 11 }, { x: -50, y: 0, z: 17, s: 7 }, { x: -50, y: 0, z: -17, s: 7 },
        ],
        deck: 4.2, halfWidth: 24, halfHeight: 12,
      };
    }
    case 'station': {
      const arms: Part[] = [];
      for (let i = 0; i < 4; i++) {
        const blade = extrude([[8, 0], [30, 6], [52, 2], [48, -4], [26, -5], [8, -3]], 4, -2, 0.8);
        blade.rotateY((i * Math.PI) / 2);
        arms.push({ geo: blade, mat: 'hull' });
      }
      return {
        parts: [
          ...arms,
          { geo: cyl(4, 18, 50, 0, 8, 0, 'y', 8), mat: 'hull' },
          { geo: cyl(18, 8, 18, 0, -24, 0, 'y', 8), mat: 'accent' },
          { geo: cyl(0.8, 3, 26, 0, 46, 0, 'y', 8), mat: 'dark' },
          { geo: torus(24, 2, -4), mat: 'accent' },
          ...greebles(83, 24, [-12, 12], 12, 0, 2.4).map((geo) => ({ geo, mat: 'dark' as MatKey })),
        ],
        engines: [{ x: 0, y: 60, z: 0, s: 7 }, { x: 0, y: -34, z: 0, s: 12 }],
        deck: 2.5, halfWidth: 52, halfHeight: 30,
      };
    }
    case 'mine':
      return mineBlueprint();
  }
}

function mineBlueprint(): Blueprint {
  const hex: Pt[] = [];
  for (let i = 0; i < 6; i++) hex.push([Math.cos((i / 6) * Math.PI * 2) * 11, Math.sin((i / 6) * Math.PI * 2) * 11]);
  return {
    parts: [
      { geo: extrude(hex, 2.4, -1.2, 0.4), mat: 'hull' },
      { geo: box(3, 14, 3, -3, 7, 0), mat: 'dark' },
      { geo: box(5, 2, 5, -3, 14, 0), mat: 'accent' },
      { geo: cyl(3, 3, 6, 5, 2, 4, 'y', 10), mat: 'accent' },
      { geo: cyl(3, 3, 6, 5, 2, -4, 'y', 10), mat: 'accent' },
      { geo: box(10, 0.8, 1.2, 0, -1.6, 0), mat: 'glow' },
    ],
    engines: [{ x: -3, y: 15.5, z: 0, s: 4 }],
    deck: 1.2, halfWidth: 11, halfHeight: 6,
  };
}

// ---------- hardpoint visuals ----------

function hardpointParts(hp: HardpointDef, scale: number): Part[] {
  const parts: Part[] = [];
  switch (hp.kind) {
    case 'weapon': {
      const heavy = hp.weapons?.some((w) => w.kind === 'heavyLaser' || w.kind === 'ion');
      const flak = hp.weapons?.every((w) => w.kind === 'flak' || w.kind === 'laser') && hp.weapons?.some((w) => w.kind === 'flak');
      const missile = hp.weapons?.some((w) => w.kind === 'missile');
      const r = scale * (heavy ? 1.5 : 1);
      if (missile) {
        parts.push({ geo: box(r * 2.2, r * 0.9, r * 2.2, 0, r * 0.45, 0), mat: 'dark' });
        for (let i = 0; i < 4; i++) parts.push({ geo: cyl(r * 0.2, r * 0.2, r * 0.3, (i % 2 - 0.5) * r, r * 0.95, (Math.floor(i / 2) - 0.5) * r, 'y', 6), mat: 'accent' });
        break;
      }
      parts.push({ geo: cyl(r, r * 1.2, r * 0.8, 0, r * 0.4, 0, 'y', 10), mat: 'dark' });
      parts.push({ geo: box(r * 1.4, r * 0.7, r * 1.2, 0, r * 1.1, 0), mat: 'hull' });
      const barrels = flak ? 3 : 2;
      for (let i = 0; i < barrels; i++) {
        const z = (i - (barrels - 1) / 2) * r * 0.5;
        parts.push({ geo: cyl(r * 0.12, r * 0.12, r * (heavy ? 2.6 : 1.8), r * (heavy ? 1.6 : 1.2), r * 1.15, z, 'x', 6), mat: 'dark' });
      }
      break;
    }
    case 'shield':
      parts.push({ geo: sphere(scale * 1.2, 0, scale * 0.3, 0, 1, 0.8, 1, 14), mat: 'accent' });
      parts.push({ geo: torus(scale * 1.25, scale * 0.12, scale * 0.35), mat: 'glow' });
      break;
    case 'engine':
      parts.push({ geo: box(scale * 2.2, scale * 1.2, scale * 2.6, 0, scale * 0.6, 0), mat: 'dark' });
      parts.push({ geo: box(scale * 0.3, scale * 0.8, scale * 2.0, -scale * 1.15, scale * 0.6, 0), mat: 'glow' });
      break;
    case 'hangar':
      parts.push({ geo: box(scale * 3.2, scale * 0.6, scale * 2.4, 0, scale * 0.3, 0), mat: 'dark' });
      parts.push({ geo: box(scale * 3.0, scale * 0.15, scale * 0.25, 0, scale * 0.62, scale * 1.0), mat: 'glow' });
      parts.push({ geo: box(scale * 3.0, scale * 0.15, scale * 0.25, 0, scale * 0.62, -scale * 1.0), mat: 'glow' });
      break;
  }
  return parts;
}

// ---------- instanced small craft ----------

/** Every fighter or bomber of one GLB type, drawn as one InstancedMesh per template mesh (so a
 * whole wing costs one draw call per material). Each craft keeps a mesh-less clone of the GLB
 * hierarchy (its transform and engine sprites); update() copies those transforms in. */
class CraftBatch {
  private parts: { mesh: THREE.InstancedMesh; local: THREE.Matrix4; geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
  private capacity = 0;
  readonly members = new Set<THREE.Object3D>();

  constructor(
    private scene: THREE.Object3D,
    template: THREE.Object3D,
  ) {
    template.updateMatrixWorld(true);
    const inv = template.matrixWorld.clone().invert();
    template.traverse((o) => {
      if (o instanceof THREE.Mesh)
        this.parts.push({ mesh: null!, local: inv.clone().multiply(o.matrixWorld), geo: o.geometry, mat: o.material as THREE.Material });
    });
    this.grow(64);
  }

  private grow(n: number) {
    this.capacity = n;
    for (const p of this.parts) {
      if (p.mesh) {
        this.scene.remove(p.mesh);
        p.mesh.dispose();
      }
      p.mesh = new THREE.InstancedMesh(p.geo, p.mat, n);
      p.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      p.mesh.frustumCulled = false;
      p.mesh.count = 0;
      this.scene.add(p.mesh);
    }
  }

  private static live(o: THREE.Object3D, scene: THREE.Object3D): 'gone' | 'hidden' | 'shown' {
    let shown = true;
    for (let c: THREE.Object3D | null = o; c; c = c.parent) {
      if (c === scene) return shown ? 'shown' : 'hidden';
      if (!c.visible) shown = false;
    }
    return 'gone';
  }

  update() {
    if (this.members.size > this.capacity) this.grow(Math.max(this.capacity * 2, this.members.size));
    let n = 0;
    for (const r of this.members) {
      const state = CraftBatch.live(r, this.scene);
      if (state === 'gone') {
        this.members.delete(r);
        continue;
      }
      if (state === 'hidden') continue;
      r.updateWorldMatrix(true, false);
      for (const p of this.parts) p.mesh.setMatrixAt(n, _m4.multiplyMatrices(r.matrixWorld, p.local));
      n++;
    }
    for (const p of this.parts) {
      p.mesh.count = n;
      p.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

const _m4 = new THREE.Matrix4();

// ---------- factory ----------

interface CachedModel {
  meshes: { geo: THREE.BufferGeometry; mat: MatKey }[];
  hardpoints: ({ geo: THREE.BufferGeometry; mat: MatKey }[] | null)[];
  bp: Blueprint;
}

export class ModelFactory {
  private mats: Record<FactionId, Record<MatKey | 'charred', THREE.Material>>;
  private glbMats: Record<FactionId, Record<GlbMatKey | 'charred', THREE.Material>>;
  private cache = new Map<string, CachedModel>();
  private glbCache = new Map<string, { root: THREE.Object3D; halfWidth: number; halfHeight: number }>();
  /** Instances built from a GLB (char() treats them differently). */
  private glbInstances = new WeakSet<ModelInstance>();
  private glowTex = makeGlowTexture();
  /** Scene the instanced small-craft batches draw into (see attach()). */
  private scene: THREE.Object3D | null = null;
  private batches = new Map<string, CraftBatch>();
  private engineMats: Record<FactionId, THREE.SpriteMaterial>;

  constructor() {
    const make = (f: FactionId, seed: number) => {
      const p = PALETTES[f];
      const tex = makeHullTextures(seed);
      tex.map.repeat.set(1 / 36, 1 / 36);
      tex.emissive.repeat.set(1 / 36, 1 / 36);
      const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(p.glow).multiplyScalar(3), toneMapped: false });
      return {
        hull: new THREE.MeshStandardMaterial({
          color: p.hull, map: tex.map, emissiveMap: tex.emissive, emissive: new THREE.Color(p.window), emissiveIntensity: 1.1,
          metalness: 0.5, roughness: 0.55,
        }),
        dark: new THREE.MeshStandardMaterial({ color: p.dark, metalness: 0.6, roughness: 0.5 }),
        accent: new THREE.MeshStandardMaterial({ color: p.accent, metalness: 0.4, roughness: 0.45 }),
        glow,
        charred: new THREE.MeshStandardMaterial({ color: 0x1a1410, emissive: 0x401000, roughness: 0.9, metalness: 0.1 }),
      };
    };
    this.mats = { covenant: make('covenant', 1234), khar: make('khar', 987) };
    this.glbMats = { covenant: this.makeGlbMaterials('covenant'), khar: this.makeGlbMaterials('khar') };
    const sprite = (f: FactionId) =>
      new THREE.SpriteMaterial({
        map: this.glowTex, color: new THREE.Color(PALETTES[f].glow).multiplyScalar(1.6), blending: THREE.AdditiveBlending,
        depthWrite: false, transparent: true, toneMapped: false,
      });
    this.engineMats = { covenant: sprite('covenant'), khar: sprite('khar') };
  }

  /** PBR materials for the GLB hulls, using the shared tiling detail textures when loaded. */
  private makeGlbMaterials(f: FactionId): Record<GlbMatKey | 'charred', THREE.Material> {
    const p = PALETTES[f];
    const tex = shipTextures(f);
    const cov = f === 'covenant';
    const std = (name: GlbMatKey, color: number, metal: number, rough: number) => {
      const m = new THREE.MeshStandardMaterial({ name, color, metalness: metal, roughness: rough });
      if (tex) {
        // ORM texture: R = cavity, G = roughness, B = metalness variation (both around 0.5)
        m.map = tex.albedo;
        m.normalMap = tex.normal;
        m.aoMap = tex.orm;
        m.aoMapIntensity = 0.8;
        m.roughnessMap = tex.orm;
        m.metalnessMap = tex.orm;
        m.roughness = rough * 2;
        m.metalness = metal * 2;
      }
      return m;
    };
    return {
      hull: std('hull', p.hull, cov ? 0.35 : 0.6, cov ? 0.5 : 0.55),
      accent: std('accent', p.accent, 0.45, 0.45),
      dark: std('dark', p.dark, 0.75, 0.42),
      team: std('team', p.team, 0.3, 0.4),
      glow: new THREE.MeshBasicMaterial({ name: 'glow', color: new THREE.Color(p.glow).multiplyScalar(3), toneMapped: false }),
      window: new THREE.MeshBasicMaterial({ name: 'window', color: new THREE.Color(p.window).multiplyScalar(1.8), toneMapped: false }),
      charred: new THREE.MeshStandardMaterial({ name: 'charred', color: 0x16110e, emissive: 0x1c0600, roughness: 0.92, metalness: 0.15 }),
    };
  }

  /** Reflection environment for the PBR hull materials. */
  setEnvironment(env: THREE.Texture, intensity = 1) {
    for (const f of ['covenant', 'khar'] as FactionId[]) {
      for (const k of ['hull', 'accent', 'dark', 'team'] as const) {
        const m = this.glbMats[f][k] as THREE.MeshStandardMaterial;
        m.envMap = env;
        m.envMapIntensity = intensity;
        m.needsUpdate = true;
      }
    }
  }

  /** Draw GLB fighters and bombers instanced into this scene (call updateBatches() every frame). */
  attach(scene: THREE.Object3D) {
    this.scene = scene;
  }

  /** Copy every small craft's transform into its instanced batch. Call before rendering. */
  updateBatches() {
    for (const b of this.batches.values()) b.update();
  }

  /** Recolour the team markings (material 'team') of every GLB ship of a faction. */
  setTeamColor(f: FactionId, color: THREE.ColorRepresentation) {
    (this.glbMats[f].team as THREE.MeshStandardMaterial).color.set(color);
  }

  material(f: FactionId, k: MatKey | 'charred'): THREE.Material {
    return this.mats[f][k];
  }

  private build(def: UnitDef): CachedModel {
    const key = def.faction + ':' + def.role;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const bp = def.faction === 'covenant' ? covenant(def.role) : khar(def.role);
    const byMat = new Map<MatKey, THREE.BufferGeometry[]>();
    for (const p of bp.parts) {
      if (!byMat.has(p.mat)) byMat.set(p.mat, []);
      byMat.get(p.mat)!.push(p.geo);
    }
    const meshes = [...byMat.entries()].map(([mat, geos]) => ({ mat, geo: merge(geos) }));
    const scale = Math.max(0.9, def.length * 0.028);
    const hardpoints = def.hardpoints.map((hp) => {
      const parts = hardpointParts(hp, def.role === 'station' ? 3.2 : scale);
      if (!parts.length) return null;
      const m = new Map<MatKey, THREE.BufferGeometry[]>();
      for (const p of parts) {
        if (!m.has(p.mat)) m.set(p.mat, []);
        m.get(p.mat)!.push(p.geo);
      }
      return [...m.entries()].map(([mat, geos]) => ({ mat, geo: merge(geos) }));
    });
    const out = { meshes, hardpoints, bp };
    this.cache.set(key, out);
    return out;
  }

  /** The loaded GLB for this unit with faction materials applied (prepared once). */
  private glb(def: UnitDef) {
    const key = def.faction + ':' + def.role;
    const hit = this.glbCache.get(key);
    if (hit) return hit;
    const tpl = shipTemplate(def.faction, def.role);
    if (!tpl) return null;
    const mats = this.glbMats[def.faction];
    const root = tpl.clone(true);
    root.position.set(0, 0, 0);
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const name = (o.material as THREE.Material).name as GlbMatKey;
      o.material = GLB_MATS.includes(name) ? mats[name] : mats.hull;
    });
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const out = {
      root,
      halfWidth: Math.max(Math.abs(box.min.z), Math.abs(box.max.z)),
      halfHeight: (box.max.y - box.min.y) / 2,
    };
    this.glbCache.set(key, out);
    return out;
  }

  create(def: UnitDef): ModelInstance {
    const g = this.glb(def);
    return g ? this.createFromGlb(def, g) : this.createProcedural(def);
  }

  private createFromGlb(def: UnitDef, src: { root: THREE.Object3D; halfWidth: number; halfHeight: number }): ModelInstance {
    const group = new THREE.Group();
    const root = src.root.clone(true);
    group.add(root);
    if (this.scene && (def.cls === 'fighter' || def.cls === 'bomber')) {
      // small craft come in squadrons: their meshes are drawn by a shared instanced batch
      const key = def.faction + ':' + def.role;
      let batch = this.batches.get(key);
      if (!batch) this.batches.set(key, (batch = new CraftBatch(this.scene, src.root)));
      const meshes: THREE.Object3D[] = [];
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) meshes.push(o);
      });
      for (const m of meshes) m.removeFromParent();
      batch.members.add(root);
    }
    const hardpoints: (THREE.Object3D | null)[] = def.hardpoints.map(() => null);
    const engineNodes: { n: number; node: THREE.Object3D }[] = [];
    root.traverse((o) => {
      const hp = HP_NODE.exec(o.name);
      if (hp) {
        const i = Number(hp[1]);
        if (i < hardpoints.length) hardpoints[i] = o;
      }
      const en = ENGINE_NODE.exec(o.name);
      if (en) engineNodes.push({ n: Number(en[1]), node: o });
    });
    engineNodes.sort((a, b) => a.n - b.n);
    const engines: THREE.Sprite[] = [];
    const engineBase: number[] = [];
    for (const { node } of engineNodes) {
      const s = new THREE.Sprite(this.engineMats[def.faction]);
      const size = Number((node.userData as { size?: number }).size ?? def.length * 0.1);
      s.scale.setScalar(size);
      node.add(s);
      engines.push(s);
      engineBase.push(size);
    }
    const inst: ModelInstance = { group, hardpoints, engines, engineBase, halfWidth: src.halfWidth, halfHeight: src.halfHeight };
    this.glbInstances.add(inst);
    return inst;
  }

  private createProcedural(def: UnitDef): ModelInstance {
    const c = this.build(def);
    const mats = this.mats[def.faction];
    const group = new THREE.Group();
    for (const m of c.meshes) {
      const mesh = new THREE.Mesh(m.geo, mats[m.mat]);
      group.add(mesh);
    }
    const hardpoints = c.hardpoints.map((parts, i) => {
      if (!parts) return null;
      const g = new THREE.Group();
      for (const p of parts) g.add(new THREE.Mesh(p.geo, mats[p.mat]));
      const o = def.hardpoints[i].offset;
      g.position.set(o[0], c.bp.deck + (def.role === 'station' ? 2 : 0), o[1]);
      if (def.hardpoints[i].kind === 'engine') g.position.y = 0;
      group.add(g);
      return g;
    });
    const engines: THREE.Sprite[] = [];
    const engineBase: number[] = [];
    for (const e of c.bp.engines) {
      const s = new THREE.Sprite(this.engineMats[def.faction]);
      s.position.set(e.x, e.y, e.z);
      s.scale.setScalar(e.s);
      group.add(s);
      engines.push(s);
      engineBase.push(e.s);
    }
    return { group, hardpoints, engines, engineBase, halfWidth: c.bp.halfWidth, halfHeight: c.bp.halfHeight };
  }

  /** Swap a destroyed hardpoint to burnt-out materials. */
  char(inst: ModelInstance, faction: FactionId, index: number) {
    const g = inst.hardpoints[index];
    if (!g) return;
    if (this.glbInstances.has(inst)) {
      const m = this.glbMats[faction];
      let engine = false;
      g.traverse((o) => {
        if (o instanceof THREE.Sprite) {
          // engine glows of a dead engine block go dark
          o.visible = false;
          engine = true;
        } else if (o instanceof THREE.Mesh) {
          if (o.material === m.glow || o.material === m.window) o.visible = false;
          else o.material = m.charred;
        }
      });
      if (!engine) {
        // knocked-out turret / dome: slumped and askew on its mount
        g.scale.set(1, 0.7, 1);
        g.rotation.set(0.12, 0.35, -0.1);
      }
      return;
    }
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        if (o.material === this.mats[faction].glow) o.visible = false;
        else o.material = this.mats[faction].charred;
      }
    });
    g.scale.set(1, 0.6, 1);
  }
}
