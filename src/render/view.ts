import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ABILITIES } from '../sim/defs';
import type { Unit } from '../sim/unit';
import type { GameEvent, World } from '../sim/world';
import { Effects } from './effects';
import { Environment } from './environment';
import { ModelFactory, type ModelInstance } from './models';
import { makeSpaceEnvironment } from './envmap';
import { perf, type PerfSource } from '../ui/perf';

interface UnitView {
  unit: Unit;
  model: ModelInstance;
  ring: THREE.Mesh;
  lastHeading: number;
  roll: number;
  burning: number[];
  warp: number;
  grow: number;
  shimmer: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
  depth: number;
  onScreen: boolean;
}

const _v = new THREE.Vector3();

export class GameView implements PerfSource {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private models = new ModelFactory();
  readonly effects = new Effects();
  private env: Environment;
  private views = new Map<number, UnitView>();
  private ringGeo = new THREE.RingGeometry(1.05, 1.18, 48).rotateX(-Math.PI / 2);
  private ringMats = {
    own: new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }),
    ownHover: new THREE.MeshBasicMaterial({ color: 0xbaffd0, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }),
    enemy: new THREE.MeshBasicMaterial({ color: 0xff4d4d, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }),
  };
  private moveMarkers: { mesh: THREE.Mesh; life: number }[] = [];
  width = 1;
  height = 1;

  constructor(
    canvas: HTMLCanvasElement,
    private world: World,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // the composer renders several passes per frame; count them all, reset once per frame
    this.renderer.info.autoReset = false;
    this.camera = new THREE.PerspectiveCamera(45, 1, 2, 30000);
    this.scene.background = new THREE.Color(0x020308);
    this.env = new Environment(world.map);
    this.scene.add(this.env.root, this.effects.root);
    this.models.setEnvironment(makeSpaceEnvironment(this.renderer, this.env.sun.position), 1.0);
    this.models.attach(this.scene);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.75, 0.4, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  project(x: number, alt: number, y: number): ScreenPoint {
    _v.set(x, alt, y).project(this.camera);
    return {
      x: (_v.x * 0.5 + 0.5) * this.width,
      y: (-_v.y * 0.5 + 0.5) * this.height,
      depth: _v.z,
      onScreen: _v.z < 1 && _v.x > -1.2 && _v.x < 1.2 && _v.y > -1.2 && _v.y < 1.2,
    };
  }

  /** Screen-space radius in pixels of a sphere of world radius r at the given world point. */
  screenRadius(x: number, alt: number, y: number, r: number): number {
    const d = this.camera.position.distanceTo(_v.set(x, alt, y));
    return (r * this.height) / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * Math.max(1, d));
  }

  /** Point on the battle plane under a screen position. */
  groundAt(sx: number, sy: number): { x: number; y: number } | null {
    const ndc = new THREE.Vector2((sx / this.width) * 2 - 1, -(sy / this.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    return { x: hit.x, y: hit.z };
  }

  objectFor = (id: number): THREE.Object3D | undefined => this.views.get(id)?.model.group;

  moveMarker(x: number, y: number, attack: boolean) {
    const mat = new THREE.MeshBasicMaterial({ color: attack ? 0xff6040 : 0x60ff90, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, 0, y);
    this.scene.add(mesh);
    this.moveMarkers.push({ mesh, life: 0.8 });
  }

  private ensureView(u: Unit): UnitView {
    let v = this.views.get(u.id);
    if (v) return v;
    const model = this.models.create(u.def);
    const ring = new THREE.Mesh(this.ringGeo, this.ringMats.own);
    ring.visible = false;
    ring.scale.setScalar(u.def.radius * 1.1);
    this.scene.add(model.group, ring);
    model.group.rotation.order = 'YXZ';
    v = { unit: u, model, ring, lastHeading: u.heading, roll: 0, burning: [], warp: 0, grow: 1, shimmer: 0 };
    // pick up hardpoints that were destroyed before this view existed
    u.hardpoints.forEach((h, i) => {
      if (!h.alive) {
        this.models.char(model, u.faction, i);
        v!.burning.push(i);
      }
    });
    this.views.set(u.id, v);
    return v;
  }

  handleEvents(events: GameEvent[]) {
    const w = this.world;
    const P = w.player;
    for (const e of events) {
      switch (e.type) {
        case 'hit': {
          const t = w.get(e.unitId);
          if (t && !t.visible[P] && e.team !== P) break;
          const faction = w.teams[e.team].faction;
          const view = t ? this.views.get(t.id) : undefined;
          if (e.shield && t && view) {
            const m = view.model;
            this.effects.shieldHit(view.model.group, t.def.length * 0.62, m.halfHeight * 1.8 + 2, m.halfWidth * 1.35 + 1,
              _v.set(e.x, e.alt, e.y).clone(), t.faction);
            this.effects.hit(e.x, e.alt, e.y, e.kind, faction);
          } else {
            this.effects.hit(e.x, e.alt, e.y, e.kind, faction);
          }
          break;
        }
        case 'explode': {
          const view = this.views.get(e.unitId);
          const u = view?.unit;
          if (u && u.def.radius >= 30) this.effects.capitalDeath(e.x, e.alt, e.y, u.def.length, u.heading);
          else this.effects.explosion(e.x, e.alt, e.y, Math.max(3, e.size * 0.9), e.size > 12);
          break;
        }
        case 'hardpointLost': {
          const view = this.views.get(e.unitId);
          if (view) {
            this.models.char(view.model, view.unit.faction, e.index);
            view.burning.push(e.index);
          }
          this.effects.explosion(e.x, e.alt + 3, e.y, 7);
          break;
        }
        case 'spawn': {
          const u = w.get(e.unitId);
          if (!u) break;
          const v = this.ensureView(u);
          if (e.hangar) v.grow = 0;
          else if (!u.isStructure) v.warp = 1;
          break;
        }
        case 'ability': {
          const u = w.get(e.unitId);
          if (!u) break;
          if (e.ability === 'ionPulse') this.effects.ionPulse(e.x, u.alt, e.y, ABILITIES.ionPulse.radius ?? 350);
          else if (e.ability === 'tractor' && e.targetId !== undefined) this.effects.addBeam(e.unitId, e.targetId, ABILITIES.tractor.duration);
          else this.effects.ring(e.x, u.alt, e.y, u.def.radius, u.def.radius * 2.5, 0.5, new THREE.Color(0xffffff).multiplyScalar(1.5));
          break;
        }
      }
    }
  }

  sync(dt: number, selected: Set<Unit>, hovered: Unit | null, targeted: Set<Unit>) {
    const w = this.world;
    const P = w.player;
    const seen = new Set<number>();
    for (const u of w.units) {
      if (u.dead) continue;
      seen.add(u.id);
      const v = this.ensureView(u);
      const g = v.model.group;
      const vis = u.visible[P];
      g.visible = vis;
      // banking from turn rate
      const dh = Math.atan2(Math.sin(u.heading - v.lastHeading), Math.cos(u.heading - v.lastHeading));
      v.lastHeading = u.heading;
      const rollTarget = Math.max(-0.9, Math.min(0.9, (dh / Math.max(dt, 1e-3)) * (u.isSmall ? 0.35 : 2.5)));
      v.roll += (rollTarget - v.roll) * Math.min(1, dt * 4);
      let x = u.pos.x, z = u.pos.y;
      if (v.warp > 0) {
        // hyperspace arrival: streak in from far behind
        const k = v.warp * v.warp;
        x -= Math.cos(u.heading) * u.def.length * 14 * k;
        z -= Math.sin(u.heading) * u.def.length * 14 * k;
        v.warp = Math.max(0, v.warp - dt * 1.4);
        if (v.warp === 0) this.effects.warpIn(u.pos.x, u.alt, u.pos.y, u.def.radius, u.faction);
      }
      if (v.grow < 1) v.grow = Math.min(1, v.grow + dt * 1.5);
      g.position.set(x, u.alt, z);
      g.rotation.set(u.isSmall ? -v.roll : -v.roll * 0.15, -u.heading, 0);
      g.scale.setScalar(0.2 + 0.8 * v.grow);

      // engines
      const thrust = u.def.speed > 0 ? Math.min(1, u.speed / (u.def.speed * 0.9)) : 0.6;
      const boost = u.effects.boost > 0 ? 1.7 : 1;
      const flick = 0.9 + Math.random() * 0.2;
      v.model.engines.forEach((s, i) => s.scale.setScalar(v.model.engineBase[i] * (0.45 + 0.75 * thrust) * boost * flick * (v.warp > 0 ? 3 : 1)));

      if (vis) {
        if (u.isSmall && thrust > 0.3 && Math.random() < 0.7) {
          const bx = u.pos.x - Math.cos(u.heading) * u.def.length * 0.5;
          const bz = u.pos.y - Math.sin(u.heading) * u.def.length * 0.5;
          this.effects.trail(bx, u.alt, bz, u.faction, u.cls === 'bomber' ? 2.6 : 2);
        }
        for (const i of v.burning) {
          if (Math.random() < dt * 10) {
            const p = u.hardpointWorld(i);
            this.effects.burn(p.x, u.alt + 2, p.y, Math.max(2, u.def.radius * 0.12));
          }
        }
        if (!u.isSmall && u.hull < u.maxHull * 0.5 && Math.random() < dt * 6 * (1 - u.hull / u.maxHull)) {
          const r = u.def.radius * 0.6;
          this.effects.burn(u.pos.x + (Math.random() - 0.5) * r, u.alt + 2, u.pos.y + (Math.random() - 0.5) * r, Math.max(2, u.def.radius * 0.1));
        }
        if (u.effects.powerShields > 0 && u.shields > 0) {
          v.shimmer -= dt;
          if (v.shimmer <= 0) {
            v.shimmer = 0.35;
            const m = v.model;
            this.effects.shieldHit(g, u.def.length * 0.62, m.halfHeight * 1.8 + 2, m.halfWidth * 1.35 + 1,
              new THREE.Vector3(u.pos.x, u.alt + 50, u.pos.y), u.faction, 0.6);
          }
        }
      }

      // selection / hover rings
      const sel = selected.has(u);
      const tgt = targeted.has(u);
      const hov = hovered === u;
      v.ring.visible = vis && (sel || tgt || hov);
      if (v.ring.visible) {
        v.ring.material = u.team === P ? (sel ? this.ringMats.own : this.ringMats.ownHover) : this.ringMats.enemy;
        v.ring.position.set(u.pos.x, u.alt - (u.isSmall ? 0 : v.model.halfHeight * 0.5), u.pos.y);
        v.ring.scale.setScalar(u.def.radius * (u.isSmall ? 1.8 : 1.15));
      }
    }
    for (const [id, v] of this.views) {
      if (seen.has(id)) continue;
      this.scene.remove(v.model.group, v.ring);
      this.views.delete(id);
    }
    this.moveMarkers = this.moveMarkers.filter((m) => {
      m.life -= dt;
      const mat = m.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, m.life / 0.8);
      m.mesh.scale.setScalar(4 + (0.8 - m.life) * 30);
      if (m.life <= 0) {
        this.scene.remove(m.mesh);
        mat.dispose();
        return false;
      }
      return true;
    });
    this.env.update(dt);
    this.effects.update(dt, w, this.camera.position.y, this.height, this.objectFor);
  }

  render() {
    this.models.updateBatches();
    this.renderer.info.reset();
    perf.gpuBegin();
    this.composer.render();
    perf.gpuEnd();
  }

  /** Scene counts for the performance panel. */
  stats(): [string, string | number][] {
    const w = this.world;
    let a = 0, b = 0;
    for (const u of w.units) {
      if (u.dead) continue;
      if (u.team === 0) a++;
      else b++;
    }
    const fx = this.effects.stats();
    return [
      ['Ships', `${a} vs ${b}`],
      ['Shots', w.projectiles.length],
      ['Particles', fx.glow + fx.smoke],
      ['Debris', fx.debris],
    ];
  }

  dispose() {
    perf.detach(this);
    this.renderer.dispose();
  }
}
