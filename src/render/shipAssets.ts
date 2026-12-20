// Loads the Blender-built ship models (public/models/*.glb, see art/blender/) and the
// shared hull detail textures. Everything is optional: whatever fails to load, or is
// still loading when the timeout hits, falls back to the procedural models in models.ts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import type { FactionId, Role } from '../sim/defs';

export interface LoadProgress {
  loaded: number;
  failed: number;
  total: number;
  done: boolean;
}

export interface HullTextures {
  albedo: THREE.Texture;
  normal: THREE.Texture;
  orm: THREE.Texture;
}

interface Manifest {
  models: string[];
  textures: Record<FactionId, { albedo: string; normal: string; orm: string }>;
}

const templates = new Map<string, THREE.Object3D>();
const hullTextures = new Map<FactionId, HullTextures>();
let loading: Promise<LoadProgress> | null = null;
let state: LoadProgress = { loaded: 0, failed: 0, total: 0, done: false };

/** Template scene of a loaded ship model, or undefined (use the procedural model). */
export function shipTemplate(faction: FactionId, role: Role): THREE.Object3D | undefined {
  return templates.get(`${faction}_${role}`);
}

export function shipTextures(faction: FactionId): HullTextures | undefined {
  return hullTextures.get(faction);
}

export function shipLoadState(): LoadProgress {
  return state;
}

/**
 * Start loading (idempotent). Resolves when everything settled or after `timeoutMs`,
 * whichever is first; never rejects.
 */
export function loadShipAssets(onProgress?: (p: LoadProgress) => void, timeoutMs = 25000): Promise<LoadProgress> {
  if (loading) {
    if (onProgress) void loading.then(onProgress);
    return loading;
  }
  const base = 'models/'; // relative, so the game works from any folder
  const report = () => onProgress?.({ ...state });
  loading = (async () => {
    let manifest: Manifest;
    try {
      const r = await fetch(`${base}manifest.json`);
      if (!r.ok) throw new Error(String(r.status));
      manifest = (await r.json()) as Manifest;
    } catch {
      state = { ...state, done: true };
      report();
      return state;
    }
    // three's glTF-only Draco decoder: the dev server serves it and the build copies it to draco/
    const draco = new DRACOLoader().setDecoderPath('draco/');
    const gltf = new GLTFLoader().setDRACOLoader(draco);
    const texLoader = new THREE.TextureLoader();
    const factions = Object.keys(manifest.textures) as FactionId[];
    state = { loaded: 0, failed: 0, total: manifest.models.length + factions.length, done: false };
    report();
    // after the timeout, late arrivals are ignored so a match never mixes model sets
    let closed = false;
    const tick = (ok: boolean) => {
      if (ok) state.loaded++;
      else state.failed++;
      report();
    };
    const loadTex = (file: string) =>
      texLoader.loadAsync(base + file).then((t) => {
        t.flipY = false; // glTF UV convention
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        t.colorSpace = THREE.NoColorSpace; // linear multipliers / vectors
        return t;
      });
    const jobs: Promise<void>[] = [];
    for (const f of factions) {
      const t = manifest.textures[f];
      jobs.push(
        Promise.all([loadTex(t.albedo), loadTex(t.normal), loadTex(t.orm)]).then(
          ([albedo, normal, orm]) => {
            if (closed) return;
            hullTextures.set(f, { albedo, normal, orm });
            tick(true);
          },
          () => tick(false),
        ),
      );
    }
    for (const key of manifest.models) {
      jobs.push(
        gltf.loadAsync(`${base}${key}.glb`).then(
          (g) => {
            if (closed) return;
            const root = g.scene.getObjectByName(key) ?? g.scene;
            templates.set(key, root);
            tick(true);
          },
          () => tick(false),
        ),
      );
    }
    let timer = 0;
    const timeout = new Promise<void>((res) => (timer = window.setTimeout(res, timeoutMs)));
    await Promise.race([Promise.allSettled(jobs), timeout]);
    clearTimeout(timer);
    closed = true;
    // the decoder workers are only needed while parsing
    void Promise.allSettled(jobs).then(() => draco.dispose());
    state = { ...state, done: true };
    report();
    return state;
  })();
  return loading;
}
