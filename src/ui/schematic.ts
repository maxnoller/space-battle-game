import * as THREE from 'three';
import type { UnitDef } from '../sim/defs';
import { shipTemplate } from '../render/shipAssets';
import { ICONS } from './icons';

/**
 * Top-down "blueprint" silhouette of a ship, rendered once per faction+role from its real model.
 * The image is white with brightness in alpha, so the HUD tints it with CSS (mask-image + background):
 * one image serves every health colour.
 */
export interface Schematic {
  /** CSS class whose mask-image is this silhouette. */
  cls: string;
  /** Half extents of the view in world units: x along the hull (forward = +x), z across it. */
  hx: number;
  hz: number;
  /** Half length / half width of the hull itself, for the shield bubble. */
  len: number;
  wid: number;
}

export const SCHEMATIC_ASPECT = 5 / 3;
const PX_W = 480;
const PX_H = Math.round(PX_W / SCHEMATIC_ASPECT);

const cache = new Map<string, Schematic>();
let sheet: HTMLStyleElement | null = null;

const shade = new THREE.ShaderMaterial({
  vertexShader: /* glsl */ `
    varying vec3 vN;
    void main() {
      vN = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vN;
    void main() {
      vec3 n = normalize(vN);
      if (!gl_FrontFacing) n = -n;
      float key = max(dot(n, normalize(vec3(-0.45, 1.0, -0.6))), 0.0);
      // plates facing the camera read darker than sloped flanks: gives the hull visible panel structure
      float rim = 1.0 - abs(n.y);
      float v = 0.22 + 0.42 * key + 0.5 * rim;
      gl_FragColor = vec4(vec3(clamp(v, 0.0, 1.0)), 1.0);
    }`,
  side: THREE.DoubleSide,
  toneMapped: false,
});

function addRule(cls: string, url: string) {
  if (!sheet) {
    sheet = document.createElement('style');
    document.head.appendChild(sheet);
  }
  sheet.sheet!.insertRule(`.${cls}{-webkit-mask-image:url(${url});mask-image:url(${url})}`);
}

/** Pixels (RGBA, top row first) → canvas whose alpha carries brightness, plus a hard outline. */
function toMaskCanvas(lum: Float32Array, cover: Uint8Array): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = PX_W;
  c.height = PX_H;
  const g = c.getContext('2d')!;
  const img = g.createImageData(PX_W, PX_H);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < PX_W && y < PX_H && cover[y * PX_W + x] === 1;
  for (let y = 0; y < PX_H; y++) {
    for (let x = 0; x < PX_W; x++) {
      const i = y * PX_W + x;
      if (!cover[i]) continue;
      let edge = false;
      for (let d = 1; d <= 2 && !edge; d++) edge = !inside(x - d, y) || !inside(x + d, y) || !inside(x, y - d) || !inside(x, y + d);
      // panel lines: wherever the shading jumps between neighbouring pixels
      let grad = 0;
      if (!edge) {
        const l = lum[i];
        grad = Math.max(Math.abs(l - lum[i - 1]), Math.abs(l - lum[i + 1]), Math.abs(l - lum[i - PX_W]), Math.abs(l - lum[i + PX_W]));
      }
      const line = Math.min(1, Math.max(0, (grad - 0.04) * 6));
      const a = edge ? 1 : Math.max(0.14 + 0.42 * lum[i], 0.35 + 0.55 * line);
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
      img.data[i * 4 + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

function frame(len: number, wid: number, def: UnitDef) {
  let hx = len * 1.18;
  let hz = wid * 1.35;
  for (const h of def.hardpoints) {
    hx = Math.max(hx, Math.abs(h.offset[0]) * 1.15 + 6);
    hz = Math.max(hz, Math.abs(h.offset[1]) * 1.15 + 6);
  }
  if (hx / hz > SCHEMATIC_ASPECT) hz = hx / SCHEMATIC_ASPECT;
  else hx = hz * SCHEMATIC_ASPECT;
  return { hx, hz };
}

function fromModel(renderer: THREE.WebGLRenderer, def: UnitDef, tpl: THREE.Object3D): { lum: Float32Array; cover: Uint8Array; len: number; wid: number; hx: number; hz: number } {
  const root = tpl.clone(true);
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.material = shade;
    if (o instanceof THREE.Sprite) o.visible = false;
  });
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const len = Math.max(Math.abs(box.min.x), Math.abs(box.max.x));
  const wid = Math.max(Math.abs(box.min.z), Math.abs(box.max.z));
  const { hx, hz } = frame(len, wid, def);

  const scene = new THREE.Scene();
  scene.add(root);
  // looking straight down, screen right = +x (bow), screen down = +z
  const cam = new THREE.OrthographicCamera(-hx, hx, hz, -hz, 0.1, 2000);
  cam.position.set(0, 1000, 0);
  cam.up.set(0, 0, -1);
  cam.lookAt(0, 0, 0);

  const rt = new THREE.WebGLRenderTarget(PX_W, PX_H, { samples: 4 });
  const prevTarget = renderer.getRenderTarget();
  const prevColor = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, cam);
  const px = new Uint8Array(PX_W * PX_H * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, PX_W, PX_H, px);
  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevColor, prevAlpha);
  rt.dispose();

  const lum = new Float32Array(PX_W * PX_H);
  const cover = new Uint8Array(PX_W * PX_H);
  for (let y = 0; y < PX_H; y++) {
    const src = (PX_H - 1 - y) * PX_W; // GL rows run bottom-up
    for (let x = 0; x < PX_W; x++) {
      const s = (src + x) * 4;
      if (px[s + 3] < 128) continue;
      cover[y * PX_W + x] = 1;
      lum[y * PX_W + x] = px[s] / 255;
    }
  }
  return { lum, cover, len, wid, hx, hz };
}

/** Fallback when the model didn't load: the role icon drawn to the same frame. */
function fromIcon(def: UnitDef) {
  const len = def.length / 2;
  const wid = def.role === 'station' ? len : def.radius * 0.7;
  const { hx, hz } = frame(len, wid, def);
  const c = document.createElement('canvas');
  c.width = PX_W;
  c.height = PX_H;
  const g = c.getContext('2d')!;
  const sx = PX_W / (2 * hx);
  g.translate(PX_W / 2, PX_H / 2);
  g.scale((len * 2 * sx) / 40, (wid * 2 * sx) / 40);
  g.translate(-20, -20);
  g.fillStyle = '#fff';
  g.fill(new Path2D(ICONS[def.role]), 'evenodd');
  const data = g.getImageData(0, 0, PX_W, PX_H).data;
  const lum = new Float32Array(PX_W * PX_H).fill(0.5);
  const cover = new Uint8Array(PX_W * PX_H);
  for (let i = 0; i < cover.length; i++) cover[i] = data[i * 4 + 3] > 128 ? 1 : 0;
  return { lum, cover, len, wid, hx, hz };
}

export function getSchematic(renderer: THREE.WebGLRenderer | null, def: UnitDef): Schematic {
  const key = `${def.faction}-${def.role}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const tpl = renderer ? shipTemplate(def.faction, def.role) : undefined;
  let r;
  try {
    r = tpl && renderer ? fromModel(renderer, def, tpl) : fromIcon(def);
  } catch {
    r = fromIcon(def);
  }
  const cls = `sch-${key}`;
  addRule(cls, toMaskCanvas(r.lum, r.cover).toDataURL());
  const out: Schematic = { cls, hx: r.hx, hz: r.hz, len: r.len, wid: r.wid };
  cache.set(key, out);
  return out;
}
