import * as THREE from 'three';
import type { FactionId, WeaponKind } from '../sim/defs';
import type { World } from '../sim/world';
import { PALETTES, makeGlowTexture } from './palette';

// ---------- Particles ----------

const PARTICLE_VS = /* glsl */ `
attribute float size;
attribute float alpha;
attribute vec3 color;
varying vec3 vColor;
varying float vAlpha;
uniform float uScale;
void main() {
  vColor = color;
  vAlpha = alpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * uScale / max(1.0, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const PARTICLE_FS = /* glsl */ `
uniform sampler2D uTex;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 t = texture2D(uTex, gl_PointCoord);
  gl_FragColor = vec4(vColor * t.rgb, t.a * vAlpha);
}`;

class Particles {
  readonly points: THREE.Points;
  private max: number;
  private count = 0;
  get live() {
    return this.count;
  }
  get capacity() {
    return this.max;
  }
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private s0: Float32Array;
  private s1: Float32Array;
  private c0: Float32Array;
  private c1: Float32Array;
  private a0: Float32Array;
  private drag: Float32Array;
  private geo: THREE.BufferGeometry;
  readonly material: THREE.ShaderMaterial;

  constructor(max: number, tex: THREE.Texture, additive: boolean) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max);
    this.s1 = new Float32Array(max);
    this.c0 = new Float32Array(max * 3);
    this.c1 = new Float32Array(max * 3);
    this.a0 = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: tex }, uScale: { value: 600 } },
      vertexShader: PARTICLE_VS,
      fragmentShader: PARTICLE_FS,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 3 : 2;
  }

  spawn(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    life: number, s0: number, s1: number,
    c0: THREE.Color, c1: THREE.Color, a0 = 1, drag = 0.6,
  ) {
    let i: number;
    if (this.count < this.max) i = this.count++;
    else i = Math.floor(Math.random() * this.max); // overwrite a random particle when full
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.s0[i] = s0; this.s1[i] = s1;
    this.c0[i3] = c0.r; this.c0[i3 + 1] = c0.g; this.c0[i3 + 2] = c0.b;
    this.c1[i3] = c1.r; this.c1[i3 + 1] = c1.g; this.c1[i3 + 2] = c1.b;
    this.a0[i] = a0;
    this.drag[i] = drag;
  }

  update(dt: number) {
    let i = 0;
    while (i < this.count) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.count--;
        this.copy(this.count, i);
        continue;
      }
      const i3 = i * 3;
      const t = 1 - this.life[i] / this.maxLife[i];
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= dr; this.vel[i3 + 1] *= dr; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.col[i3] = this.c0[i3] + (this.c1[i3] - this.c0[i3]) * t;
      this.col[i3 + 1] = this.c0[i3 + 1] + (this.c1[i3 + 1] - this.c0[i3 + 1]) * t;
      this.col[i3 + 2] = this.c0[i3 + 2] + (this.c1[i3 + 2] - this.c0[i3 + 2]) * t;
      this.alpha[i] = this.a0[i] * (t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9);
      i++;
    }
    this.geo.setDrawRange(0, this.count);
    for (const k of ['position', 'color', 'size', 'alpha']) (this.geo.attributes[k] as THREE.BufferAttribute).needsUpdate = true;
  }

  private copy(from: number, to: number) {
    if (from === to) return;
    const f3 = from * 3, t3 = to * 3;
    for (let k = 0; k < 3; k++) {
      this.pos[t3 + k] = this.pos[f3 + k];
      this.vel[t3 + k] = this.vel[f3 + k];
      this.c0[t3 + k] = this.c0[f3 + k];
      this.c1[t3 + k] = this.c1[f3 + k];
      this.col[t3 + k] = this.col[f3 + k];
    }
    this.life[to] = this.life[from];
    this.maxLife[to] = this.maxLife[from];
    this.s0[to] = this.s0[from];
    this.s1[to] = this.s1[from];
    this.a0[to] = this.a0[from];
    this.drag[to] = this.drag[from];
    this.size[to] = this.size[from];
    this.alpha[to] = this.alpha[from];
  }
}

// ---------- Shield flashes ----------

const SHIELD_VS = /* glsl */ `
varying vec3 vN;
varying vec3 vView;
varying vec3 vLocal;
void main() {
  vLocal = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.xyz;
  vN = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
}`;

const SHIELD_FS = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uImpact;
uniform float uAlpha;
uniform float uBase;
varying vec3 vN;
varying vec3 vView;
varying vec3 vLocal;
void main() {
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vView))), 2.2);
  float d = distance(normalize(vLocal), normalize(uImpact));
  float hit = exp(-d * d * 9.0);
  float hex = 0.75 + 0.25 * sin(vLocal.x * 40.0) * sin(vLocal.z * 40.0) * sin(vLocal.y * 40.0);
  float a = (f * (0.25 + uBase) + hit * 1.3 * hex) * uAlpha;
  gl_FragColor = vec4(uColor * a, a);
}`;

interface ShieldFlash {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  target: THREE.Object3D | null;
  life: number;
}

interface Ring {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  r0: number;
  r1: number;
}

interface Debris {
  life: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  scale: number;
}

interface Beam {
  fromId: number;
  toId: number;
  life: number;
}

interface Scheduled {
  t: number;
  fn: () => void;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

const C = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const FIRE0 = C(0xffd080, 2.2);
const FIRE1 = C(0xff3010, 0.6);
const SPARK = C(0xfff0c0, 3);
const SMOKE0 = C(0x4a4642);
const SMOKE1 = C(0x1a1816);
const WHITE = C(0xffffff, 3);
const ION = C(0x7aa8ff, 3);

export class Effects {
  readonly root = new THREE.Group();
  private glow: Particles;
  private smoke: Particles;
  private bolts: THREE.InstancedMesh;
  private orbs: THREE.InstancedMesh;
  private shields: ShieldFlash[] = [];
  private rings: Ring[] = [];
  private debris: Debris[] = [];
  private debrisMesh: THREE.InstancedMesh;
  private beams: Beam[] = [];
  private beamMesh: THREE.InstancedMesh;
  private beamMat: THREE.MeshBasicMaterial;
  private scheduled: Scheduled[] = [];
  private time = 0;
  private boltColors: Record<FactionId, Record<string, THREE.Color>>;

  constructor() {
    const tex = makeGlowTexture();
    this.glow = new Particles(9000, tex, true);
    this.smoke = new Particles(3000, tex, false);
    this.root.add(this.smoke.points, this.glow.points);

    const boltGeo = new THREE.BoxGeometry(1, 1, 1);
    const boltMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.bolts = new THREE.InstancedMesh(boltGeo, boltMat, 3000);
    this.bolts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bolts.setColorAt(0, new THREE.Color());
    this.bolts.frustumCulled = false;
    this.bolts.count = 0;
    const orbGeo = new THREE.SphereGeometry(1, 8, 6);
    this.orbs = new THREE.InstancedMesh(orbGeo, boltMat.clone(), 800);
    this.orbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.orbs.setColorAt(0, new THREE.Color());
    this.orbs.frustumCulled = false;
    this.orbs.count = 0;
    this.root.add(this.bolts, this.orbs);

    const shieldGeo = new THREE.SphereGeometry(1, 28, 18);
    for (let i = 0; i < 40; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color() }, uImpact: { value: new THREE.Vector3(1, 0, 0) }, uAlpha: { value: 0 }, uBase: { value: 0 } },
        vertexShader: SHIELD_VS,
        fragmentShader: SHIELD_FS,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(shieldGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 4;
      this.root.add(mesh);
      this.shields.push({ mesh, mat, target: null, life: 0 });
    }

    const ringGeo = new THREE.RingGeometry(0.92, 1, 64);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.rings.push({ mesh, mat, life: 0, maxLife: 1, r0: 1, r1: 1 });
    }

    const debrisGeo = new THREE.TetrahedronGeometry(1, 0);
    const debrisMat = new THREE.MeshStandardMaterial({ color: 0x2a2622, emissive: 0x501800, roughness: 0.8, metalness: 0.3 });
    this.debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, 500);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.count = 0;
    this.debrisMesh.frustumCulled = false;
    this.root.add(this.debrisMesh);

    this.beamMat = new THREE.MeshBasicMaterial({ color: C(0x66ffcc, 2), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    beamGeo.translate(0, 0.5, 0);
    beamGeo.rotateX(Math.PI / 2);
    this.beamMesh = new THREE.InstancedMesh(beamGeo, this.beamMat, 32);
    this.beamMesh.count = 0;
    this.beamMesh.frustumCulled = false;
    this.root.add(this.beamMesh);

    const mk = (f: FactionId) => {
      const p = PALETTES[f];
      return {
        laser: C(p.laser, 3),
        fighterLaser: C(p.laser, 2.4),
        heavyLaser: C(p.heavy, 4),
        ion: ION,
        flak: C(0xffd890, 2),
        missile: C(0xfff0d0, 3),
        torpedo: C(p.glow, 4),
      };
    };
    this.boltColors = { covenant: mk('covenant'), khar: mk('khar') };
  }

  // ---------- spawners ----------

  explosion(x: number, y: number, z: number, size: number, big = false) {
    const n = Math.min(70, 6 + size * 1.2);
    this.glow.spawn(x, y, z, 0, 0, 0, 0.35, size * 5, size * 9, WHITE, FIRE0, 1, 0);
    for (let i = 0; i < n; i++) {
      const v = randDir().multiplyScalar(size * (0.6 + Math.random() * 1.6));
      this.glow.spawn(x, y, z, v.x, v.y * 0.6, v.z, 0.5 + Math.random() * 1.0, size * 0.8, size * 2.2, FIRE0, FIRE1, 1, 1.5);
    }
    for (let i = 0; i < n * 0.7; i++) {
      const v = randDir().multiplyScalar(size * (3 + Math.random() * 6) + 20);
      this.glow.spawn(x, y, z, v.x, v.y * 0.5, v.z, 0.3 + Math.random() * 0.6, 1.5 + size * 0.08, 0.5, SPARK, FIRE1, 1, 1.2);
    }
    for (let i = 0; i < n * 0.5; i++) {
      const v = randDir().multiplyScalar(size * (0.3 + Math.random() * 0.6));
      this.smoke.spawn(x, y, z, v.x, v.y * 0.5, v.z, 2 + Math.random() * 2.5, size * 1.2, size * 3.5, SMOKE0, SMOKE1, 0.55, 0.4);
    }
    if (size >= 8) this.ring(x, y, z, size * 0.5, size * (big ? 7 : 4), big ? 1.4 : 0.8, FIRE0);
    if (size >= 6) {
      const k = Math.min(60, Math.floor(size * 0.8));
      for (let i = 0; i < k; i++) {
        if (this.debris.length >= 500) break;
        const v = randDir().multiplyScalar(size * (0.4 + Math.random() * 1.4));
        this.debris.push({
          life: 3 + Math.random() * 4,
          pos: new THREE.Vector3(x + (Math.random() - 0.5) * size, y, z + (Math.random() - 0.5) * size),
          vel: new THREE.Vector3(v.x, v.y * 0.4, v.z),
          rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
          spin: new THREE.Vector3(Math.random() * 4 - 2, Math.random() * 4 - 2, Math.random() * 4 - 2),
          scale: 0.3 + Math.random() * size * 0.08,
        });
      }
    }
  }

  /** A big ship breaking apart: a chain of blasts along its hull, then one large one. */
  capitalDeath(x: number, y: number, z: number, length: number, heading: number) {
    const n = Math.round(4 + length / 12);
    const c = Math.cos(heading), s = Math.sin(heading);
    for (let i = 0; i < n; i++) {
      const f = (Math.random() - 0.5) * length * 0.9;
      const l = (Math.random() - 0.5) * length * 0.25;
      this.schedule(i * 0.18 + Math.random() * 0.1, () =>
        this.explosion(x + f * c - l * s, y + (Math.random() - 0.5) * 4, z + f * s + l * c, length * 0.12 + Math.random() * 4),
      );
    }
    this.schedule(n * 0.18 + 0.2, () => this.explosion(x, y, z, length * 0.45, true));
  }

  hit(x: number, y: number, z: number, kind: WeaponKind, faction: FactionId) {
    const col = this.boltColors[faction][kind] ?? SPARK;
    const heavy = kind === 'heavyLaser' || kind === 'torpedo' || kind === 'ion';
    const n = heavy ? 6 : 2;
    this.glow.spawn(x, y, z, 0, 0, 0, heavy ? 0.3 : 0.15, heavy ? 10 : 4, heavy ? 16 : 6, col, FIRE1, 1, 0);
    for (let i = 0; i < n; i++) {
      const v = randDir().multiplyScalar(30 + Math.random() * 50);
      this.glow.spawn(x, y, z, v.x, v.y, v.z, 0.2 + Math.random() * 0.3, 1.2, 0.3, SPARK, FIRE1, 1, 2);
    }
    if (kind === 'torpedo') this.explosion(x, y, z, 4);
    if (kind === 'flak') {
      this.glow.spawn(x, y, z, 0, 0, 0, 0.25, 8, 14, C(0xffc070, 2), FIRE1, 1, 0);
      this.smoke.spawn(x, y, z, 0, 0, 0, 1.2, 4, 10, SMOKE0, SMOKE1, 0.5, 0);
    }
  }

  shieldHit(target: THREE.Object3D, sx: number, sy: number, sz: number, hitWorld: THREE.Vector3, faction: FactionId, base = 0) {
    let slot = this.shields.find((s) => s.life <= 0);
    if (!slot) slot = this.shields.reduce((a, b) => (a.life < b.life ? a : b));
    slot.target = target;
    slot.life = 0.45;
    slot.mesh.visible = true;
    slot.mesh.scale.set(sx, sy, sz);
    slot.mesh.position.copy(target.position);
    slot.mesh.quaternion.copy(target.quaternion);
    slot.mesh.updateMatrixWorld();
    const local = slot.mesh.worldToLocal(hitWorld.clone());
    slot.mat.uniforms.uImpact.value.copy(local.lengthSq() > 0 ? local : new THREE.Vector3(1, 0, 0));
    slot.mat.uniforms.uColor.value.copy(C(PALETTES[faction].glow, 1.6));
    slot.mat.uniforms.uBase.value = base;
  }

  ring(x: number, y: number, z: number, r0: number, r1: number, life: number, color: THREE.Color) {
    let slot = this.rings.find((r) => r.life <= 0);
    if (!slot) slot = this.rings[0];
    slot.life = slot.maxLife = life;
    slot.r0 = r0;
    slot.r1 = r1;
    slot.mat.color.copy(color);
    slot.mesh.position.set(x, y, z);
    slot.mesh.visible = true;
  }

  ionPulse(x: number, y: number, z: number, radius: number) {
    this.ring(x, y, z, 10, radius, 1.2, ION);
    this.ring(x, y, z, 5, radius * 0.8, 1.0, C(0xbfe0ff, 2));
    this.glow.spawn(x, y, z, 0, 0, 0, 0.5, 80, 220, ION, C(0x203070), 1, 0);
  }

  warpIn(x: number, y: number, z: number, size: number, faction: FactionId) {
    const col = C(PALETTES[faction].glow, 3);
    this.glow.spawn(x, y, z, 0, 0, 0, 0.6, size * 4, size * 0.5, WHITE, col, 1, 0);
    this.ring(x, y, z, size * 0.5, size * 3, 0.6, col);
  }

  addBeam(fromId: number, toId: number, life: number) {
    this.beams.push({ fromId, toId, life });
  }

  /** Thruster exhaust trail for small craft. */
  trail(x: number, y: number, z: number, faction: FactionId, size: number) {
    const col = C(PALETTES[faction].glow, 1.8);
    this.glow.spawn(x, y, z, 0, 0, 0, 0.35, size, size * 0.2, col, C(0x000000), 0.7, 0);
  }

  missileTrail(x: number, y: number, z: number) {
    this.smoke.spawn(x, y, z, (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 1.0, 1.5, 4, SMOKE0, SMOKE1, 0.35, 0.5);
  }

  burn(x: number, y: number, z: number, size: number) {
    const v = randDir().multiplyScalar(4);
    this.glow.spawn(x, y, z, v.x, Math.abs(v.y) + 3, v.z, 0.5 + Math.random() * 0.5, size, size * 0.3, FIRE0, FIRE1, 0.9, 0.5);
    if (Math.random() < 0.5) this.smoke.spawn(x, y + 1, z, v.x * 0.5, 6, v.z * 0.5, 2.5, size * 0.8, size * 3, SMOKE0, SMOKE1, 0.4, 0.2);
  }

  schedule(delay: number, fn: () => void) {
    this.scheduled.push({ t: this.time + delay, fn });
  }

  // ---------- per-frame ----------

  stats() {
    return {
      glow: this.glow.live,
      glowMax: this.glow.capacity,
      smoke: this.smoke.live,
      smokeMax: this.smoke.capacity,
      bolts: this.bolts.count + this.orbs.count,
      debris: this.debris.length,
    };
  }

  update(dt: number, world: World, cameraHeight: number, viewportH: number, objectFor: (id: number) => THREE.Object3D | undefined) {
    this.time += dt;
    if (this.scheduled.length) {
      const due = this.scheduled.filter((s) => s.t <= this.time);
      this.scheduled = this.scheduled.filter((s) => s.t > this.time);
      for (const s of due) s.fn();
    }
    const scale = viewportH * 0.9;
    this.glow.material.uniforms.uScale.value = scale;
    this.smoke.material.uniforms.uScale.value = scale;
    this.glow.update(dt);
    this.smoke.update(dt);
    this.updateProjectiles(world, cameraHeight);

    for (const s of this.shields) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0 || !s.target || !s.target.parent) {
        s.mesh.visible = false;
        s.life = 0;
        continue;
      }
      s.mesh.position.copy(s.target.position);
      s.mesh.quaternion.copy(s.target.quaternion);
      s.mat.uniforms.uAlpha.value = Math.min(1, s.life / 0.3);
    }
    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      const e = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * e);
      r.mat.opacity = 1 - t;
    }
    // debris
    let n = 0;
    this.debris = this.debris.filter((d) => (d.life -= dt) > 0);
    for (const d of this.debris) {
      d.pos.addScaledVector(d.vel, dt);
      d.vel.multiplyScalar(1 - 0.15 * dt);
      d.rot.x += d.spin.x * dt;
      d.rot.y += d.spin.y * dt;
      d.rot.z += d.spin.z * dt;
      _q.setFromEuler(d.rot);
      _s.setScalar(d.scale * Math.min(1, d.life));
      _m.compose(d.pos, _q, _s);
      this.debrisMesh.setMatrixAt(n++, _m);
    }
    this.debrisMesh.count = n;
    this.debrisMesh.instanceMatrix.needsUpdate = true;

    // tractor beams
    const bm = this.beamMesh;
    let b = 0;
    this.beams = this.beams.filter((bb) => (bb.life -= dt) > 0);
    for (const beam of this.beams) {
      const a = objectFor(beam.fromId);
      const t = objectFor(beam.toId);
      if (!a || !t) continue;
      _p.copy(t.position).sub(a.position);
      const len = _p.length();
      _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _p.normalize());
      const w = 1.2 + Math.sin(this.time * 12) * 0.4;
      _s.set(w, w, len);
      _m.compose(a.position, _q, _s);
      bm.setMatrixAt(b++, _m);
      if (Math.random() < 0.5) {
        const f = Math.random();
        this.glow.spawn(a.position.x + (t.position.x - a.position.x) * f, a.position.y + (t.position.y - a.position.y) * f,
          a.position.z + (t.position.z - a.position.z) * f, 0, 0, 0, 0.4, 3, 0.5, C(0x66ffcc, 2), C(0x003020), 0.8, 0);
      }
    }
    bm.count = b;
    bm.instanceMatrix.needsUpdate = true;
  }

  private updateProjectiles(world: World, cameraHeight: number) {
    let nb = 0;
    let no = 0;
    const thick = Math.max(0.5, cameraHeight / 900); // keep bolts readable when zoomed out
    for (const p of world.projectiles) {
      if (p.dead) continue;
      const col = this.boltColors[p.faction][p.kind];
      const heading = Math.atan2(p.dirY, p.dirX);
      if (p.kind === 'missile' || p.kind === 'torpedo') {
        if (no >= 800) continue;
        const r = p.kind === 'torpedo' ? 1.6 : 0.9;
        _p.set(p.x, p.alt, p.y);
        _s.setScalar(r * Math.max(1, thick * 0.8));
        _m.compose(_p, _q.identity(), _s);
        this.orbs.setMatrixAt(no, _m);
        this.orbs.setColorAt(no, col);
        no++;
        if (p.kind === 'missile') {
          if (Math.random() < 0.6) this.missileTrail(p.x, p.alt, p.y);
        } else {
          this.glow.spawn(p.x, p.alt, p.y, 0, 0, 0, 0.3, 5, 1, col, _c.setRGB(0, 0, 0), 0.8, 0);
        }
        continue;
      }
      if (nb >= 3000) continue;
      let len = 6, w = 0.45;
      if (p.kind === 'heavyLaser') { len = 14; w = 1.2; }
      else if (p.kind === 'ion') { len = 10; w = 1.6; }
      else if (p.kind === 'fighterLaser') { len = 4; w = 0.3; }
      else if (p.kind === 'flak') { len = 2.5; w = 0.4; }
      _p.set(p.x, p.alt, p.y);
      _e.set(0, -heading, 0);
      _q.setFromEuler(_e);
      _s.set(len, w * thick, w * thick);
      _m.compose(_p, _q, _s);
      this.bolts.setMatrixAt(nb, _m);
      this.bolts.setColorAt(nb, col);
      nb++;
    }
    this.bolts.count = nb;
    this.orbs.count = no;
    this.bolts.instanceMatrix.needsUpdate = true;
    this.orbs.instanceMatrix.needsUpdate = true;
    if (this.bolts.instanceColor) this.bolts.instanceColor.needsUpdate = true;
    if (this.orbs.instanceColor) this.orbs.instanceColor.needsUpdate = true;
  }
}

function randDir(): THREE.Vector3 {
  const u = Math.random() * 2 - 1;
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(1 - u * u);
  return new THREE.Vector3(r * Math.cos(a), u, r * Math.sin(a));
}

