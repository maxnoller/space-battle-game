import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapDef } from '../sim/map';
import { FEATURES } from '../sim/defs';
import { fieldRocks, type Rock } from '../sim/rocks';
import { makeGlowTexture } from './palette';

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function cloudTexture(seed: number, hue: [number, number, number]): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const r = rng(seed);
  for (let i = 0; i < 60; i++) {
    const x = S / 2 + (r() - 0.5) * S * 0.55;
    const y = S / 2 + (r() - 0.5) * S * 0.55;
    const rad = S * (0.08 + r() * 0.25);
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    const k = 0.5 + r() * 0.5;
    grad.addColorStop(0, `rgba(${hue[0] * k | 0},${hue[1] * k | 0},${hue[2] * k | 0},${0.05 + r() * 0.08})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function planetTexture(): THREE.CanvasTexture {
  const W = 1024, H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const r = rng(77);
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#2a3f55');
  grad.addColorStop(0.5, '#3d6a7c');
  grad.addColorStop(1, '#22344a');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // banded storms
  for (let i = 0; i < 90; i++) {
    const y = r() * H;
    const h = 2 + r() * 18;
    const a = 0.05 + r() * 0.12;
    g.fillStyle = r() < 0.5 ? `rgba(200,230,240,${a})` : `rgba(10,30,50,${a})`;
    g.fillRect(0, y, W, h);
  }
  // continents / cloud swirls
  for (let i = 0; i < 400; i++) {
    const x = r() * W, y = r() * H, rad = 4 + r() * 40;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    const light = r() < 0.6;
    gr.addColorStop(0, light ? 'rgba(230,245,255,0.18)' : 'rgba(60,90,70,0.25)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

const ATMO_VS = /* glsl */ `
varying vec3 vN;
varying vec3 vView;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.xyz;
  vN = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
}`;
const ATMO_FS = /* glsl */ `
uniform vec3 uColor;
varying vec3 vN;
varying vec3 vView;
void main() {
  float f = pow(1.0 - max(0.0, dot(normalize(vN), normalize(vView))), 3.0);
  gl_FragColor = vec4(uColor * f, f);
}`;

function randUnit(r: () => number): THREE.Vector3 {
  const u = r() * 2 - 1;
  const a = r() * Math.PI * 2;
  const s = Math.sqrt(1 - u * u);
  return new THREE.Vector3(s * Math.cos(a), u, s * Math.sin(a));
}

/**
 * A lumpy, cratered rock. Vertices are welded first so neighbouring faces move
 * together (displacing an unwelded icosphere tears it into shards), then pushed
 * by smooth directional noise and dented with craters. Vertex colours darken
 * crater floors and add mineral streaks.
 */
function rockGeometry(seed: number): THREE.BufferGeometry {
  const r = rng(seed);
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 3);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const waves = Array.from({ length: 6 }, () => ({ d: randUnit(r), f: 1.2 + r() * 3.5, a: 0.04 + r() * 0.1, p: r() * 6 }));
  const craters = Array.from({ length: 3 + Math.floor(r() * 4) }, () => ({ d: randUnit(r), size: 0.22 + r() * 0.35, depth: 0.06 + r() * 0.12 }));
  const stretch = new THREE.Vector3(1 + r() * 0.6, 0.65 + r() * 0.25, 0.8 + r() * 0.4);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let n = 1;
    for (const w of waves) n += w.a * Math.sin(w.f * v.dot(w.d) * Math.PI + w.p);
    let shade = 1;
    for (const c of craters) {
      const t = v.distanceTo(c.d) / c.size;
      if (t < 1) {
        n -= c.depth * (1 - t * t);
        shade -= 0.25 * (1 - t);
      } else if (t < 1.35) {
        n += c.depth * 0.35 * (1 - (t - 1) / 0.35);
      }
    }
    const streak = 0.9 + 0.1 * Math.sin(v.x * 9 + v.y * 5) * Math.sin(v.z * 7);
    shade *= streak;
    v.multiplyScalar(n).multiply(stretch);
    pos.setXYZ(i, v.x, v.y, v.z);
    col[i * 3] = shade;
    col[i * 3 + 1] = shade * 0.97;
    col[i * 3 + 2] = shade * 0.93;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

interface RockInstance {
  pos: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  scale: number;
}

export class Environment {
  readonly root = new THREE.Group();
  private asteroids: { mesh: THREE.InstancedMesh; data: RockInstance[] }[] = [];
  private rockGeos: THREE.BufferGeometry[] = [];
  private planet: THREE.Mesh;
  private nebulaSprites: THREE.Sprite[] = [];
  private time = 0;
  readonly sun: THREE.DirectionalLight;

  constructor(map: MapDef) {
    const r = rng(42);

    // Stars
    const N = 7000;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const u = r() * 2 - 1;
      const a = r() * Math.PI * 2;
      const rr = Math.sqrt(1 - u * u);
      const R = 9000;
      pos[i * 3] = rr * Math.cos(a) * R;
      pos[i * 3 + 1] = u * R;
      pos[i * 3 + 2] = rr * Math.sin(a) * R;
      const t = r();
      const b = 0.4 + r() * 0.9;
      col[i * 3] = b * (t < 0.2 ? 0.8 : 1);
      col[i * 3 + 1] = b * 0.95;
      col[i * 3 + 2] = b * (t > 0.8 ? 0.7 : 1.1);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, depthWrite: false, toneMapped: false }));
    this.root.add(stars);

    // Distant nebula clouds
    const hues: [number, number, number][] = [[120, 70, 200], [40, 120, 220], [200, 70, 120], [60, 160, 170]];
    for (let i = 0; i < 9; i++) {
      const mat = new THREE.SpriteMaterial({ map: cloudTexture(100 + i, hues[i % hues.length]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 });
      const s = new THREE.Sprite(mat);
      const a = r() * Math.PI * 2;
      const el = (r() - 0.6) * 1.2;
      s.position.set(Math.cos(a) * 7000, Math.sin(el) * 5000 - 1500, Math.sin(a) * 7000);
      s.scale.setScalar(5000 + r() * 5000);
      this.root.add(s);
    }

    // Planet below the battle plane
    this.planet = new THREE.Mesh(
      new THREE.SphereGeometry(2300, 64, 48),
      new THREE.MeshStandardMaterial({ map: planetTexture(), roughness: 0.9, metalness: 0, color: 0x9aa4b0 }),
    );
    this.planet.position.set(-4400, -6600, -6800);
    this.planet.rotation.set(1.1, 0, 0.3);
    this.root.add(this.planet);
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(2300 * 1.035, 64, 48),
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(0x60b0ff).multiplyScalar(1.4) } },
        vertexShader: ATMO_VS, fragmentShader: ATMO_FS, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide,
      }),
    );
    atmo.position.copy(this.planet.position);
    this.root.add(atmo);

    // Sun
    const glowTex = makeGlowTexture();
    const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(0xfff0d8).multiplyScalar(3), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    sunSprite.position.set(6000, 2600, 4000);
    sunSprite.scale.setScalar(1400);
    this.root.add(sunSprite);
    this.sun = new THREE.DirectionalLight(0xfff2e0, 2.0);
    this.sun.position.copy(sunSprite.position).normalize().multiplyScalar(1000);
    this.root.add(this.sun);
    this.root.add(new THREE.HemisphereLight(0x8fb0ff, 0x302018, 0.55));
    this.root.add(new THREE.AmbientLight(0x404858, 0.5));

    // Asteroid fields: a handful of distinct rock shapes, instanced
    this.rockGeos = [11, 23, 37, 53, 71, 89].map(rockGeometry);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a8078, roughness: 0.92, metalness: 0.05, vertexColors: true });
    // same rocks the sim uses, so small craft visibly weave between them
    for (const field of fieldRocks(map)) this.addRocks(rockMat, field, r);
    if (FEATURES.mining) {
      // mining nodes: one ore-rich centrepiece with a few smaller chunks around it
      const oreMat = new THREE.MeshStandardMaterial({ color: 0xb8945a, roughness: 0.6, metalness: 0.45, vertexColors: true, emissive: 0x2a1600 });
      for (const n of map.nodes) this.addField(oreMat, n.x, n.y, 34, 9, r, 11);
    }

    // Hazard nebulae (shields fail inside)
    for (const n of map.nebulae) {
      for (let i = 0; i < 7; i++) {
        const mat = new THREE.SpriteMaterial({ map: cloudTexture(300 + i, [170, 80, 230]), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.75 });
        const s = new THREE.Sprite(mat);
        s.position.set(n.x + (r() - 0.5) * n.r * 0.8, -10 + r() * 30, n.y + (r() - 0.5) * n.r * 0.8);
        s.scale.setScalar(n.r * (1.6 + r() * 0.8));
        this.root.add(s);
        this.nebulaSprites.push(s);
      }
      // lightning-ish glow core
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(0xa070ff).multiplyScalar(0.6), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      core.position.set(n.x, 0, n.y);
      core.scale.setScalar(n.r * 1.4);
      this.root.add(core);
      this.nebulaSprites.push(core);
    }

    // Faint tactical grid on the battle plane
    const grid = new THREE.GridHelper(Math.max(map.halfWidth, map.halfHeight) * 2.4, 36, 0x284060, 0x1a2a40);
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.18;
    (grid.material as THREE.Material).depthWrite = false;
    grid.position.y = -30;
    this.root.add(grid);
    // Map boundary
    const hw = map.halfWidth, hh = map.halfHeight;
    const bgeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-hw, -30, -hh), new THREE.Vector3(hw, -30, -hh), new THREE.Vector3(hw, -30, hh), new THREE.Vector3(-hw, -30, hh), new THREE.Vector3(-hw, -30, -hh),
    ]);
    this.root.add(new THREE.Line(bgeo, new THREE.LineBasicMaterial({ color: 0x3a6090, transparent: true, opacity: 0.4 })));
  }

  private addRocks(mat: THREE.Material, rocks: Rock[], r: () => number) {
    const buckets: RockInstance[][] = this.rockGeos.map(() => []);
    for (const k of rocks) {
      buckets[Math.floor(r() * buckets.length)].push({
        pos: new THREE.Vector3(k.x, k.alt, k.y),
        rot: new THREE.Euler(r() * 6, r() * 6, r() * 6),
        spin: new THREE.Vector3((r() - 0.5) * 0.3, (r() - 0.5) * 0.3, (r() - 0.5) * 0.3),
        scale: k.scale,
      });
    }
    this.addBuckets(mat, buckets, r);
  }

  private addBuckets(mat: THREE.Material, buckets: RockInstance[][], r: () => number) {
    const tint = new THREE.Color();
    buckets.forEach((data, gi) => {
      if (!data.length) return;
      const mesh = new THREE.InstancedMesh(this.rockGeos[gi], mat, data.length);
      data.forEach((_, i) => {
        const k = 0.75 + r() * 0.35;
        mesh.setColorAt(i, tint.setRGB(k, k * (0.95 + r() * 0.05), k * (0.9 + r() * 0.08)));
      });
      this.asteroids.push({ mesh, data });
      this.root.add(mesh);
    });
  }

  private addField(mat: THREE.Material, cx: number, cz: number, radius: number, count: number, r: () => number, core: number) {
    const buckets: RockInstance[][] = this.rockGeos.map(() => []);
    const add = (inst: RockInstance) => buckets[Math.floor(r() * buckets.length)].push(inst);
    if (core > 0) {
      add({ pos: new THREE.Vector3(cx, -8, cz), rot: new THREE.Euler(r() * 6, r() * 6, r() * 6), spin: new THREE.Vector3(0.02, 0.05, 0.01), scale: core });
    }
    for (let i = 0; i < count; i++) {
      const a = r() * Math.PI * 2;
      const d = (core > 0 ? 0.45 + 0.55 * r() : Math.sqrt(r())) * radius;
      const big = core === 0 && r() < 0.07;
      add({
        pos: new THREE.Vector3(cx + Math.cos(a) * d, -6 + (r() - 0.5) * 22, cz + Math.sin(a) * d),
        rot: new THREE.Euler(r() * 6, r() * 6, r() * 6),
        spin: new THREE.Vector3((r() - 0.5) * 0.3, (r() - 0.5) * 0.3, (r() - 0.5) * 0.3),
        scale: big ? 7 + r() * 6 : 1.5 + r() * r() * 4.5,
      });
    }
    this.addBuckets(mat, buckets, r);
  }

  update(dt: number) {
    this.time += dt;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    for (const f of this.asteroids) {
      f.data.forEach((d, i) => {
        d.rot.x += d.spin.x * dt;
        d.rot.y += d.spin.y * dt;
        d.rot.z += d.spin.z * dt;
        q.setFromEuler(d.rot);
        s.setScalar(d.scale);
        m.compose(d.pos, q, s);
        f.mesh.setMatrixAt(i, m);
      });
      f.mesh.instanceMatrix.needsUpdate = true;
    }
    this.planet.rotation.y += dt * 0.004;
    this.nebulaSprites.forEach((sp, i) => {
      sp.material.rotation += dt * 0.01 * (i % 2 ? 1 : -1);
    });
  }
}
