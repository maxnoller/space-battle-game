import * as THREE from 'three';
import type { FactionId } from '../sim/defs';

export interface Palette {
  hull: number;
  accent: number;
  dark: number;
  /** Team markings on GLB hulls (material 'team'); recoloured from code per team. */
  team: number;
  glow: number;
  laser: number;
  heavy: number;
  window: number;
  ui: string;
}

export const PALETTES: Record<FactionId, Palette> = {
  covenant: {
    hull: 0x9aa3b0,
    accent: 0x34507a,
    dark: 0x3b4352,
    team: 0x2f7fe0,
    glow: 0x6fd0ff,
    laser: 0x6fe4ff,
    heavy: 0x9ff0ff,
    window: 0xfff0cc,
    ui: '#5cc8ff',
  },
  khar: {
    hull: 0x9a6c4a,
    accent: 0x8e2420,
    dark: 0x2e2623,
    team: 0xc0301e,
    glow: 0xff6a3a,
    laser: 0xff5a32,
    heavy: 0xffa040,
    window: 0xffb070,
    ui: '#ff6a3a',
  },
};

export const TEAM_COLORS = ['#4ade80', '#f05252'];

/** Hull panel texture: plating seams, grime and tiny lit windows (in the emissive map). */
export function makeHullTextures(seed: number): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const e = document.createElement('canvas');
  e.width = e.height = S;
  const ge = e.getContext('2d')!;
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  g.fillStyle = '#d8d8d8';
  g.fillRect(0, 0, S, S);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, S, S);
  // plates
  for (let i = 0; i < 260; i++) {
    const w = 16 + rnd() * 90;
    const h = 8 + rnd() * 50;
    const x = rnd() * S;
    const y = rnd() * S;
    const v = 170 + rnd() * 70;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(40,40,40,0.55)';
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, w, h);
  }
  // trenches
  for (let i = 0; i < 18; i++) {
    g.fillStyle = 'rgba(30,30,30,0.6)';
    if (rnd() < 0.5) g.fillRect(0, rnd() * S, S, 2 + rnd() * 3);
    else g.fillRect(rnd() * S, 0, 2 + rnd() * 3, S);
  }
  // grime
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = `rgba(0,0,0,${rnd() * 0.08})`;
    g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 6, 1 + rnd() * 6);
  }
  // windows, in rows
  for (let i = 0; i < 70; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const n = 3 + Math.floor(rnd() * 12);
    for (let k = 0; k < n; k++) {
      if (rnd() < 0.3) continue;
      ge.fillStyle = `rgba(255,255,255,${0.5 + rnd() * 0.5})`;
      ge.fillRect(x + k * 4, y, 2, 2);
      g.fillStyle = '#222';
      g.fillRect(x + k * 4, y, 2, 2);
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  const emissive = new THREE.CanvasTexture(e);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.wrapS = emissive.wrapT = THREE.RepeatWrapping;
  return { map, emissive };
}

/** Soft round sprite used for glows and particles. */
export function makeGlowTexture(): THREE.CanvasTexture {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.6)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
