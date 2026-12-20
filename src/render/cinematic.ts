import * as THREE from 'three';
import type { Unit } from '../sim/unit';
import type { GameEvent, World } from '../sim/world';
import './cinematic.css';

/**
 * Autonomous "battle cinematographer". Given a World and a camera it keeps
 * choosing subjects and shots forever, with no player input:
 *
 *   establishing  wide, slow orbit over the hottest cluster of the battle
 *   orbit         slow orbit around one ship, sometimes from below the plane
 *   chase         behind and above a ship, looking ahead along its heading
 *   flyby         camera parked ahead of a moving ship, low; it pans as the ship passes
 *   broadside     dolly alongside a ship, sliding from rear quarter to front quarter
 *   duel          over the shoulder of an attacker, framing it and its target
 *   hardpoint     close-up on a hardpoint (cut on hardpointLost, or a detail shot)
 *   demise        held shot on a big explosion, slow pull-back
 *
 * Shots are hard cuts (4–8 s in game, 7–13 s in menu mode). Sim events can
 * interrupt the current shot once it has run its minimum hold time.
 */

type ShotKind = 'establishing' | 'orbit' | 'chase' | 'flyby' | 'broadside' | 'duel' | 'hardpoint' | 'demise' | 'hold';

interface Shot {
  kind: ShotKind;
  subject: Unit | null;
  other: Unit | null;
  /** fixed world point (three.js coords): explosion, cluster center, parked flyby camera */
  point: THREE.Vector3;
  cam: THREE.Vector3;
  t: number;
  dur: number;
  minHold: number;
  priority: number;
  side: number;
  height: number;
  dist: number;
  angle: number;
  spin: number;
  fov0: number;
  fov1: number;
  roll: number;
  hp: number;
  caption: string | null;
  /** position/look smoothing rates (1/s) */
  posRate: number;
  lookRate: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();

const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const smooth = (t: number) => t * t * (3 - 2 * t);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];

function weighted<T>(items: [T, number][]): T | null {
  let sum = 0;
  for (const [, w] of items) sum += Math.max(0, w);
  if (sum <= 0) return null;
  let r = Math.random() * sum;
  for (const [it, w] of items) {
    r -= Math.max(0, w);
    if (r <= 0) return it;
  }
  return items[items.length - 1][0];
}

/** Bounding size used for framing and hull clearance. */
function size(u: Unit): number {
  return Math.max(u.def.radius, u.def.length * 0.5);
}

export class CinematicDirector {
  private shot: Shot;
  private world: World;
  private readonly menu: boolean;
  private baseFov: number;
  // smoothed subject state
  private anchor = new THREE.Vector3();
  private anchorVel = new THREE.Vector3();
  private anchorRaw = new THREE.Vector3();
  private head = new THREE.Vector3(1, 0, 0);
  private anchorId = -1;
  // smoothed camera state
  private camPos = new THREE.Vector3();
  private lookPos = new THREE.Vector3();
  /** camera/look offsets from the subject, smoothed in the subject's frame (no lag behind fast ships) */
  private camOff = new THREE.Vector3();
  private lookOff = new THREE.Vector3();
  private fov = 45;
  private snap = true;
  // blend-in from the pose the camera had at start()
  private blendPos = new THREE.Vector3();
  private blendQuat = new THREE.Quaternion();
  private blendFov = 45;
  private blendT = 1;
  private blendDur = 1.4;
  private recent: number[] = [];
  private forced: ShotKind | null = null;
  private shotsSinceWide = 0;
  private lastEventCut = -99;
  private clock = 0;
  /** previous frame's unit array: still holds units removed this frame */
  private prevUnits: Unit[] = [];
  private explodeWatch = new Map<number, { x: number; y: number; alt: number; size: number }>();

  constructor(
    private camera: THREE.PerspectiveCamera,
    world: World,
    opts: { menu?: boolean } = {},
  ) {
    this.world = world;
    this.menu = !!opts.menu;
    this.baseFov = camera.fov;
    this.fov = camera.fov;
    this.shot = this.makeShot('establishing', null);
  }

  /** Caption for the current shot, e.g. "Khar Ascendancy · Leviathan", or null. */
  get caption(): string | null {
    return this.shot.caption;
  }

  /** Name of the current shot type (debug / UI). */
  get shotKind(): string {
    return this.shot.kind;
  }

  /** Point the camera is looking at, in sim coordinates, plus camera distance (for audio). */
  get listener(): { x: number; y: number; distance: number } {
    return { x: this.lookPos.x, y: this.lookPos.z, distance: this.camPos.distanceTo(this.lookPos) };
  }

  /** Swap in a new world (e.g. the menu restarts its background battle). */
  setWorld(world: World) {
    this.world = world;
    this.explodeWatch.clear();
    this.recent = [];
    this.cut();
  }

  /** Begin from the camera's current pose and blend into the first shot. */
  start() {
    this.baseFov = this.camera.fov;
    this.blendPos.copy(this.camera.position);
    this.blendQuat.copy(this.camera.quaternion);
    this.blendFov = this.camera.fov;
    this.blendT = 0;
    this.blendDur = this.menu ? 2.2 : 1.4;
    this.recent = [];
    this.shotsSinceWide = 0;
    this.explodeWatch.clear();
    // first shot: something big and close-ish, not an instant wide
    this.cut();
  }

  /** Restore the FOV captured at start(). */
  stop() {
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  dispose() {
    this.explodeWatch.clear();
  }

  /** Force a cut to a new shot. `kind` (debug) asks for a particular shot type when the subject allows it. */
  cut(kind?: string) {
    this.explodeWatch.clear();
    this.forced = (kind as ShotKind) ?? null;
    this.shot = this.chooseShot();
    this.forced = null;
    this.snap = true;
  }

  // ---------- events ----------

  onEvents(events: GameEvent[]) {
    const w = this.world;
    const P = w.player;
    const s = this.shot;
    const canCut = s.t >= s.minHold && this.clock - this.lastEventCut > (this.menu ? 6 : 3.5);
    let best: { pri: number; make: () => Shot | null } | null = null;
    const offer = (pri: number, make: () => Shot | null) => {
      if (!best || pri > best.pri) best = { pri, make };
    };
    for (const e of events) {
      if (e.type === 'explode') {
        const subj = s.subject?.id === e.unitId || s.other?.id === e.unitId;
        if (subj) this.explodeWatch.set(e.unitId, { x: e.x, y: e.y, alt: e.alt, size: e.size });
        if (e.size < 7 && !subj) continue;
        // don't cut if it's already nicely in frame
        if (!subj && this.inFrame(e.x, e.alt, e.y, e.size)) continue;
        const pri = e.size >= 30 ? 10 : e.size >= 14 ? 7 : e.size >= 7 ? 4 : 2;
        const who = this.unitById(e.unitId);
        offer(pri, () => this.demiseShot(e.x, e.alt, e.y, e.size, e.team, who ? who.def.name : null));
      } else if (e.type === 'hardpointLost') {
        const u = w.get(e.unitId);
        if (!u || !u.visible[P]) continue;
        if (s.subject === u && (s.kind === 'hardpoint' || this.inFrame(e.x, e.alt, e.y, 10))) continue;
        offer(6, () => this.hardpointShot(u, e.index, true));
      } else if (e.type === 'ability') {
        const u = w.get(e.unitId);
        if (!u || !u.visible[P]) continue;
        if (e.ability === 'ionPulse') offer(5, () => this.makeShot('orbit', u, { dist: 520, height: 260, priority: 5, caption: `${this.name(u)} · Ion Pulse` }));
        else if (e.ability === 'tractor' && e.targetId !== undefined) {
          const t = w.get(e.targetId);
          if (t) offer(4, () => this.makeShot('duel', u, { other: t, priority: 4 }));
        }
      }
    }
    const b = best as { pri: number; make: () => Shot | null } | null;
    if (b && canCut && b.pri > s.priority) {
      const next = b.make();
      if (next) {
        this.explodeWatch.clear();
        this.shot = next;
        this.snap = true;
        this.lastEventCut = this.clock;
      }
    }
  }

  // ---------- per frame ----------

  update(dt: number) {
    dt = Math.min(dt, 0.1);
    this.clock += dt;
    this.prevUnits = this.world.units;
    let s = this.shot;
    s.t += dt;

    // subject lost mid-shot
    const lost = (s.subject && s.subject.dead) || (s.other && s.other.dead);
    if (lost && s.kind !== 'demise' && s.kind !== 'hold') {
      const dead = s.subject && s.subject.dead ? s.subject : s.other!;
      const ex = this.explodeWatch.get(dead.id);
      if (ex && ex.size >= 7 && (dead === s.subject || dead.def.radius >= 14)) {
        this.shot = s = this.demiseShot(ex.x, ex.alt, ex.y, ex.size, dead.team, dead.def.name, true);
        this.snap = false; // keep the camera where it is: we're already looking at it
        s.cam.copy(this.camPos);
      } else {
        this.shot = s = this.holdShot(dead === s.subject ? 1.2 : 1.6);
      }
    }
    if (s.t >= s.dur || this.shotBroken(s)) {
      this.cut();
      s = this.shot;
    }

    this.trackSubject(dt, s.subject);
    const goalPos = _a, goalLook = _b;
    this.frame(s, goalPos, goalLook);
    this.clearance(goalPos, s.subject);

    const rel = !!s.subject && (s.kind === 'orbit' || s.kind === 'chase' || s.kind === 'broadside' || s.kind === 'duel' || s.kind === 'hardpoint');
    if (this.snap) {
      this.camPos.copy(goalPos);
      this.lookPos.copy(goalLook);
      this.fov = s.fov0;
      this.snap = false;
    } else if (rel) {
      this.camOff.lerp(goalPos.sub(this.anchor), damp(s.posRate, dt));
      this.lookOff.lerp(goalLook.sub(this.anchor), damp(s.lookRate, dt));
      this.camPos.addVectors(this.anchor, this.camOff);
      this.lookPos.addVectors(this.anchor, this.lookOff);
    } else {
      this.camPos.lerp(goalPos, damp(s.posRate, dt));
      this.lookPos.lerp(goalLook, damp(s.lookRate, dt));
    }
    this.camOff.subVectors(this.camPos, this.anchor);
    this.lookOff.subVectors(this.lookPos, this.anchor);
    this.clearance(this.camPos, s.subject);
    const k = Math.min(1, s.t / s.dur);
    const fovGoal = s.fov0 + (s.fov1 - s.fov0) * smooth(k);
    this.fov += (fovGoal - this.fov) * damp(4, dt);

    // pose
    const cam = this.camera;
    const up = _c.copy(UP);
    if (s.roll) {
      const fwd = new THREE.Vector3().subVectors(this.lookPos, this.camPos).normalize();
      up.applyAxisAngle(fwd, s.roll);
    }
    _m.lookAt(this.camPos, this.lookPos, up);
    _q.setFromRotationMatrix(_m);
    let fov = this.fov;
    if (this.blendT < 1) {
      this.blendT = Math.min(1, this.blendT + dt / this.blendDur);
      const e = smooth(this.blendT);
      cam.position.lerpVectors(this.blendPos, this.camPos, e);
      cam.quaternion.slerpQuaternions(this.blendQuat, _q, e);
      fov = this.blendFov + (fov - this.blendFov) * e;
    } else {
      cam.position.copy(this.camPos);
      cam.quaternion.copy(_q);
    }
    if (Math.abs(cam.fov - fov) > 1e-3) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }

  // ---------- subject tracking ----------

  private trackSubject(dt: number, u: Unit | null) {
    if (!u) return;
    if (u.id !== this.anchorId) {
      this.anchorId = u.id;
      this.anchor.set(u.pos.x, u.alt, u.pos.y);
      this.anchorRaw.copy(this.anchor);
      this.anchorVel.set(Math.cos(u.heading) * u.speed, 0, Math.sin(u.heading) * u.speed);
      this.head.set(Math.cos(u.heading), 0, Math.sin(u.heading));
      return;
    }
    if (u.dead || dt <= 0) return;
    // Filter the raw position, then add back the steady-state lag (v/k) so a
    // fast ship stays where the shot framed it. Fighters jink a lot: position
    // is followed closely, heading loosely.
    const k = u.isSmall ? 12 : 9;
    const raw = _c.set(u.pos.x, u.alt, u.pos.y);
    const prev = this.anchorRaw.clone();
    this.anchorRaw.lerp(raw, damp(k, dt));
    this.anchorVel.lerp(prev.sub(this.anchorRaw).multiplyScalar(-1 / dt), damp(3, dt));
    this.anchor.copy(this.anchorRaw).addScaledVector(this.anchorVel, 1 / k);
    const h = new THREE.Vector3(Math.cos(u.heading), 0, Math.sin(u.heading));
    this.head.lerp(h, damp(u.isSmall ? 1.4 : 2.5, dt)).normalize();
  }

  // ---------- framing ----------

  /** Writes the desired camera position and look target for the current shot. */
  private frame(s: Shot, pos: THREE.Vector3, look: THREE.Vector3) {
    const A = this.anchor;
    const H = this.head;
    const side = new THREE.Vector3(-H.z, 0, H.x).multiplyScalar(s.side);
    const u = s.subject;
    const r = u ? size(u) : 0;
    switch (s.kind) {
      case 'establishing': {
        const a = s.angle + s.spin * s.t;
        pos.set(s.point.x + Math.cos(a) * s.dist, s.point.y + s.height, s.point.z + Math.sin(a) * s.dist);
        look.copy(s.point);
        break;
      }
      case 'orbit': {
        const a = s.angle + s.spin * s.t;
        pos.set(A.x + Math.cos(a) * s.dist, A.y + s.height, A.z + Math.sin(a) * s.dist);
        look.copy(A).addScaledVector(H, r * 0.25);
        break;
      }
      case 'chase': {
        const back = s.dist;
        pos.copy(A).addScaledVector(H, -back).addScaledVector(UP, s.height).addScaledVector(side, r * 0.6 + 2);
        look.copy(A).addScaledVector(H, r * 4 + 30);
        break;
      }
      case 'flyby': {
        pos.copy(s.cam);
        look.copy(A);
        break;
      }
      case 'broadside': {
        const k = s.t / s.dur;
        const along = (k - 0.5) * 2 * (r * 1.3 + 10);
        pos.copy(A).addScaledVector(side, s.dist).addScaledVector(H, along).addScaledVector(UP, s.height);
        look.copy(A).addScaledVector(H, along * 0.35);
        break;
      }
      case 'duel': {
        const B = s.other && !s.other.dead ? _c.set(s.other.pos.x, s.other.alt, s.other.pos.y) : s.point;
        if (s.other && !s.other.dead) s.point.copy(B);
        const dir = new THREE.Vector3().subVectors(B, A);
        dir.y = 0;
        const d = dir.length();
        if (d > 1e-3) dir.divideScalar(d);
        else dir.copy(H);
        const sd = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(s.side);
        // stand far enough back that a big target fits in frame instead of filling it
        const rb = s.other ? size(s.other) : 0;
        const back = Math.max(s.dist, rb * 2.2 - d);
        pos.copy(A).addScaledVector(dir, -back).addScaledVector(UP, s.height + rb * 0.35).addScaledVector(sd, r * 1.2 + 8 + rb * 0.4);
        look.lerpVectors(A, B, 0.6);
        break;
      }
      case 'hardpoint': {
        if (u && !u.dead && s.hp >= 0) {
          const w = u.hardpointWorld(s.hp);
          s.point.set(w.x, u.alt + 3, w.y);
        }
        // offset outward from the ship's center through the hardpoint, plus up
        const out = new THREE.Vector3(s.point.x - A.x, 0, s.point.z - A.z);
        if (out.lengthSq() < 1) out.copy(side);
        out.normalize();
        const k = smooth(Math.min(1, s.t / s.dur));
        const d = s.dist * (1.15 - 0.3 * k);
        pos.copy(s.point).addScaledVector(out, d).addScaledVector(H, s.side * d * 0.5).addScaledVector(UP, s.height);
        look.copy(s.point);
        break;
      }
      case 'demise': {
        const k = smooth(Math.min(1, s.t / s.dur));
        const dir = _c.subVectors(s.cam, s.point).normalize();
        pos.copy(s.point).addScaledVector(dir, s.dist * (1 + 0.35 * k));
        look.copy(s.point);
        break;
      }
      case 'hold': {
        pos.copy(this.camPos);
        look.copy(this.lookPos);
        break;
      }
    }
  }

  /** Push a camera position out of ship hulls (heading-aligned ellipsoids) and asteroid fields. */
  private clearance(p: THREE.Vector3, subject: Unit | null) {
    for (const u of this.world.units) {
      if (u.dead) continue;
      const small = u.isSmall;
      if (small && u !== subject) continue;
      const r = u.def.radius;
      // semi-axes: along the keel, across the beam, vertical (hulls are long and flat)
      const ax = small ? 7 : u.def.length * 0.5 * 1.08 + 6;
      const az = small ? 7 : (u.isStructure ? r : r * 0.6) + 6;
      const ay = small ? 7 : (u.isStructure ? r * 0.6 : r * 0.35) + 5;
      const dx = p.x - u.pos.x, dy = p.y - u.alt, dz = p.z - u.pos.y;
      const m = Math.max(ax, az);
      if (Math.abs(dx) > m || Math.abs(dz) > m || Math.abs(dy) > ay) continue;
      const c = Math.cos(u.heading), s = Math.sin(u.heading);
      const lf = dx * c + dz * s, ll = -dx * s + dz * c;
      const n = Math.hypot(lf / ax, ll / az, dy / ay);
      if (n >= 1) continue;
      if (n < 1e-4) {
        p.y = u.alt + ay;
        continue;
      }
      const k = 1 / n;
      const nf = lf * k, nl = ll * k;
      p.set(u.pos.x + nf * c - nl * s, u.alt + dy * k, u.pos.y + nf * s + nl * c);
    }
    for (const f of this.world.map.asteroids) {
      const d = Math.hypot(p.x - f.x, p.z - f.y);
      if (d > f.r + 25) continue;
      // rocks sit roughly between y=-30 and y=+20: lift the camera over them
      const edge = Math.max(0, Math.min(1, (f.r + 25 - d) / 40));
      const minY = -30 + 70 * edge;
      if (p.y > -50 && p.y < minY) p.y = minY;
    }
  }

  private inFrame(x: number, alt: number, z: number, radius: number): boolean {
    const v = _c.set(x, alt, z).project(this.camera);
    if (v.z > 1 || Math.abs(v.x) > 0.75 || Math.abs(v.y) > 0.6) return false;
    const d = this.camera.position.distanceTo(_c.set(x, alt, z));
    return d < Math.max(250, radius * 18);
  }

  /** True if a big ship (other than the ones we film) blocks the line of sight. */
  private occluded(from: THREE.Vector3, to: THREE.Vector3, ignore: (Unit | null)[]): boolean {
    const seg = _c.subVectors(to, from);
    const len2 = seg.lengthSq();
    if (len2 < 1) return false;
    for (const u of this.world.units) {
      if (u.dead || u.isSmall || ignore.includes(u)) continue;
      const r = size(u) * 0.8;
      const px = u.pos.x - from.x, py = u.alt - from.y, pz = u.pos.y - from.z;
      const t = Math.max(0, Math.min(1, (px * seg.x + py * seg.y + pz * seg.z) / len2));
      const qx = from.x + seg.x * t - u.pos.x, qy = from.y + seg.y * t - u.alt, qz = from.z + seg.z * t - u.pos.y;
      if (qx * qx + qy * qy + qz * qz < r * r) return true;
    }
    return false;
  }

  /** End the shot early if it went bad (subject far gone, etc.). */
  private shotBroken(s: Shot): boolean {
    if (s.kind === 'flyby' && s.subject && s.t > 1.5) {
      const d = s.cam.distanceTo(this.anchor);
      if (d > size(s.subject) * 9 + 160) return true;
    }
    if (s.kind === 'duel' && s.other && !s.other.dead && s.subject) {
      const d = Math.hypot(s.subject.pos.x - s.other.pos.x, s.subject.pos.y - s.other.pos.y);
      if (d > 1100) return true;
    }
    return false;
  }

  // ---------- shot choice ----------

  private visible(u: Unit): boolean {
    return !u.dead && u.visible[this.world.player] && u.role !== 'mine';
  }

  private interest(u: Unit): number {
    const w = this.world;
    const clsW: Record<string, number> = { fighter: 1.4, bomber: 1.8, corvette: 2.4, frigate: 3.8, capital: 5.5, structure: 2.6 };
    let s = clsW[u.cls] ?? 1;
    if (u.role === 'battleship') s += 1;
    if (this.menu && (u.cls === 'capital' || u.cls === 'frigate')) s *= 1.5;
    // fighter shots read as empty space at menu pacing; keep them rare there
    if (this.menu && u.isSmall) s *= 0.4;
    const sinceHit = w.time - u.lastDamaged;
    if (sinceHit < 3) s += 3;
    else if (sinceHit < 8) s += 1;
    s += Math.min(4, u.nearby.length) * 0.6;
    if (u.order.type === 'attack' || u.engage) s += 1;
    if (!u.isSmall && u.hull < u.maxHull * 0.25 && sinceHit < 4) s += 4; // about to go
    if (u.age < 3 && !u.isStructure) s += 1.5; // fresh warp-in
    if (u.isStructure && sinceHit > 8) s *= 0.4;
    const idx = this.recent.indexOf(u.squad ? -u.squad.id : u.id);
    if (idx >= 0) s *= [0.04, 0.15, 0.3, 0.5, 0.7][this.recent.length - 1 - idx] ?? 0.8;
    return s * rand(0.6, 1.4);
  }

  private remember(u: Unit) {
    this.recent.push(u.squad ? -u.squad.id : u.id);
    if (this.recent.length > 5) this.recent.shift();
  }

  private chooseShot(): Shot {
    let cands = this.world.units.filter((u) => this.visible(u));
    if (!cands.length) return this.makeShot('establishing', null);
    const wideEvery = this.menu ? 3 : 5;
    if (this.forced === 'establishing' || (!this.forced && this.shotsSinceWide >= wideEvery && Math.random() < 0.7)) {
      this.shotsSinceWide = 0;
      return this.makeShot('establishing', null);
    }
    this.shotsSinceWide++;
    if (this.forced) {
      const f = this.forced;
      const ok = cands.filter((u) =>
        f === 'flyby' || f === 'chase' ? u.def.speed > 0 && u.speed > u.def.speed * 0.2
        : f === 'hardpoint' ? u.hardpoints.some((h) => h.alive)
        : f === 'duel' ? !!this.targetOf(u)
        : f === 'broadside' ? !u.isStructure
        : true);
      if (ok.length) cands = ok;
    }
    const scored = cands.map((u) => [u, this.interest(u)] as [Unit, number]).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const u = weighted(scored) ?? cands[0];
    this.remember(u);
    const moving = u.def.speed > 0 && u.speed > u.def.speed * 0.2;
    const target = this.targetOf(u);
    const live = u.hardpoints.some((h) => h.alive);
    let opts: [ShotKind, number][];
    switch (u.cls) {
      case 'fighter':
      case 'bomber':
        opts = [['chase', 5], ['duel', target ? 3 : 0], ['flyby', moving ? 2.5 : 0], ['orbit', moving ? 0 : 1]];
        break;
      case 'corvette':
        opts = [['chase', 3], ['flyby', moving ? 2.5 : 0], ['broadside', 2], ['duel', target ? 2 : 0], ['orbit', 1]];
        break;
      case 'frigate':
        opts = [['broadside', 3], ['flyby', moving ? 3 : 0], ['orbit', 2], ['chase', 1.5], ['duel', target ? 2 : 0], ['hardpoint', live ? 0.8 : 0]];
        break;
      case 'capital':
        opts = [['flyby', moving ? 4 : 0], ['broadside', 3], ['orbit', 3], ['chase', 1], ['duel', target ? 1.5 : 0], ['hardpoint', live ? 1.2 : 0]];
        break;
      default:
        opts = [['orbit', 4], ['hardpoint', live ? 1 : 0]];
    }
    if (this.menu) opts = opts.map(([k, w]) => [k, k === 'orbit' || k === 'flyby' || k === 'broadside' ? w * 1.6 : w]);
    if (this.forced && opts.some(([k, w]) => k === this.forced && w > 0)) opts = [[this.forced, 1]];
    // try a few variants and keep one with a clear line of sight
    let shot: Shot | null = null;
    for (let i = 0; i < 4; i++) {
      const kind = weighted(opts) ?? 'orbit';
      const s = kind === 'hardpoint' ? this.hardpointShot(u, -1, false) : this.makeShot(kind, u, { other: kind === 'duel' ? target : null });
      if (!s) continue;
      shot = s;
      const p = new THREE.Vector3(), l = new THREE.Vector3();
      this.anchorId = -1;
      this.trackSubject(0, u);
      this.frame(s, p, l);
      if (!this.occluded(p, l, [u, s.other])) break;
    }
    return shot ?? this.makeShot('orbit', u);
  }

  private targetOf(u: Unit): Unit | null {
    let t: Unit | undefined | null = null;
    if (u.order.type === 'attack') t = this.world.get(u.order.targetId);
    t = t ?? u.engage ?? u.nearby.find((n) => !n.dead) ?? null;
    if (!t || t.dead || !t.visible[this.world.player]) return null;
    if (Math.hypot(t.pos.x - u.pos.x, t.pos.y - u.pos.y) > 900) return null;
    return t;
  }

  private name(u: Unit): string {
    return `${this.world.factionName(u.team)} · ${u.def.name}`;
  }

  private base(kind: ShotKind, subject: Unit | null): Shot {
    const m = this.menu ? 1.6 : 1;
    return {
      kind, subject, other: null,
      point: new THREE.Vector3(), cam: new THREE.Vector3(),
      t: 0, dur: rand(4.5, 7.5) * m, minHold: (this.menu ? 3 : 1.8),
      priority: 0, side: Math.random() < 0.5 ? -1 : 1,
      height: 0, dist: 0, angle: Math.random() * Math.PI * 2, spin: 0,
      fov0: 45, fov1: 45, roll: 0, hp: -1,
      caption: subject ? this.name(subject) : null,
      posRate: 4, lookRate: 6,
    };
  }

  private makeShot(kind: ShotKind, u: Unit | null, o: Partial<Shot> = {}): Shot {
    const s = this.base(kind, u);
    const r = u ? size(u) : 0;
    const big = u ? !u.isSmall : false;
    switch (kind) {
      case 'establishing': {
        const c = this.hotspot();
        s.point.copy(c.center);
        s.dist = Math.max(this.menu ? 520 : 420, c.spread * 2.1);
        s.height = s.dist * rand(0.28, 0.5);
        s.spin = rand(0.03, 0.06) * s.side;
        s.fov0 = 42; s.fov1 = 38;
        s.dur = rand(6, 8) * (this.menu ? 1.5 : 1);
        s.caption = c.empty ? null : this.world.map.name;
        s.posRate = 2; s.lookRate = 2;
        break;
      }
      case 'orbit': {
        s.dist = r * (big ? 3.4 : 9) + (big ? 40 : 18);
        s.height = (Math.random() < 0.3 ? -0.3 : rand(0.15, 0.5)) * s.dist;
        s.spin = rand(0.08, 0.16) * s.side * (big ? 1 : 2.2) / (this.menu ? 1.5 : 1);
        s.fov0 = 44; s.fov1 = 40;
        s.posRate = 3; s.lookRate = 5;
        break;
      }
      case 'chase': {
        s.dist = r * (big ? 3.2 : 9) + (big ? 30 : 22);
        s.height = r * (big ? 1.1 : 2.5) + (big ? 14 : 6);
        s.fov0 = big ? 48 : 56; s.fov1 = s.fov0 - 4;
        s.dur = rand(4, 6.5) * (this.menu ? 1.4 : 1);
        s.posRate = big ? 3 : 5; s.lookRate = big ? 4 : 3;
        s.roll = rand(-0.05, 0.05);
        break;
      }
      case 'flyby': {
        // park the camera beside the subject's predicted path
        if (!u) break;
        const speed = Math.max(u.speed, 4);
        const lead = big ? Math.min(4.5, (r * 1.2 + 25) / speed + 1.5) : 1.8;
        const hx = Math.cos(u.heading), hz = Math.sin(u.heading);
        const off = big ? r * 1.25 + 22 : r * 4 + 14;
        const low = big ? -(r * 0.35 + 6) * (Math.random() < 0.65 ? 1 : -0.6) : rand(-4, 8);
        s.cam.set(
          u.pos.x + hx * speed * lead - hz * off * s.side,
          u.alt + low,
          u.pos.y + hz * speed * lead + hx * off * s.side,
        );
        this.clearance(s.cam, u);
        s.fov0 = big ? 40 : 34; s.fov1 = s.fov0 - 6;
        s.dur = big ? rand(6, 8.5) * (this.menu ? 1.3 : 1) : rand(3, 4.2);
        s.posRate = 20; s.lookRate = big ? 4 : 6;
        s.roll = rand(-0.08, 0.08);
        break;
      }
      case 'broadside': {
        s.dist = r * (big ? 2.4 : 7) + (big ? 35 : 20);
        s.height = r * rand(-0.2, 0.5) + 4;
        s.fov0 = 40; s.fov1 = 36;
        s.posRate = 3; s.lookRate = 5;
        break;
      }
      case 'duel': {
        if (!u) break;
        s.other = o.other ?? this.targetOf(u);
        if (!s.other) return this.makeShot('chase', u);
        s.point.set(s.other.pos.x, s.other.alt, s.other.pos.y);
        s.dist = r * (big ? 2.2 : 7) + (big ? 30 : 20);
        s.height = r * (big ? 0.9 : 2.5) + 8;
        s.fov0 = 46; s.fov1 = 42;
        s.caption = `${this.name(u)}  ›  ${s.other.def.name}`;
        s.posRate = 3; s.lookRate = 2.5;
        break;
      }
    }
    Object.assign(s, o);
    if (s.minHold > s.dur) s.minHold = s.dur * 0.6;
    return s;
  }

  private hardpointShot(u: Unit, index: number, lost: boolean): Shot | null {
    if (!u.hardpoints.length) return null;
    let i = index;
    if (i < 0) {
      const alive = u.hardpoints.map((h, k) => (h.alive ? k : -1)).filter((k) => k >= 0);
      if (!alive.length) return null;
      i = pick(alive);
    }
    const s = this.base('hardpoint', u);
    s.hp = i;
    const w = u.hardpointWorld(i);
    s.point.set(w.x, u.alt + 3, w.y);
    // far enough back that the hardpoint's explosion doesn't white out the frame
    s.dist = lost ? Math.max(70, size(u) * 1.3) : Math.max(42, size(u) * 0.95);
    s.height = s.dist * rand(0.5, 0.85);
    s.fov0 = lost ? 42 : 38; s.fov1 = s.fov0 - 6;
    s.dur = lost ? rand(3.2, 4.2) : rand(4, 5.5) * (this.menu ? 1.3 : 1);
    s.priority = lost ? 6 : 0;
    s.posRate = 4; s.lookRate = 6;
    const hp = u.hardpoints[i].def.name;
    s.caption = lost ? `${this.name(u)} · ${hp} destroyed` : `${this.name(u)} · ${hp}`;
    this.anchorId = -1;
    return s;
  }

  private unitById(id: number): Unit | undefined {
    const s = this.shot;
    if (s.subject?.id === id) return s.subject;
    if (s.other?.id === id) return s.other;
    return this.prevUnits.find((u) => u.id === id) ?? this.world.units.find((u) => u.id === id);
  }

  private demiseShot(x: number, alt: number, z: number, sz: number, team: number, name: string | null, keepCam = false): Shot {
    const s = this.base('demise', null);
    s.point.set(x, alt, z);
    s.dist = sz * 4.5 + 45;
    if (keepCam) {
      s.cam.copy(this.camPos);
      s.dist = Math.max(s.dist * 0.8, Math.min(this.camPos.distanceTo(s.point), s.dist * 2));
    } else {
      // keep roughly the current viewing direction so the cut reads, but come in close and low
      const a = Math.atan2(this.camPos.z - z, this.camPos.x - x) + rand(-0.6, 0.6);
      s.cam.set(x + Math.cos(a) * 100, alt + 100 * rand(0.15, 0.45), z + Math.sin(a) * 100);
    }
    s.dur = sz >= 30 ? 4.6 : sz >= 14 ? 3.6 : 2.6;
    s.minHold = s.dur * 0.8;
    s.priority = 8;
    s.fov0 = 44; s.fov1 = 48;
    s.posRate = 3; s.lookRate = 6;
    s.caption = name ? `${this.world.factionName(team as 0 | 1)} · ${name} destroyed` : null;
    return s;
  }

  private holdShot(dur: number): Shot {
    const s = this.base('hold', null);
    s.dur = dur;
    s.minHold = 0;
    s.caption = this.shot.caption;
    return s;
  }

  /** Weighted center of the busiest part of the battle. */
  private hotspot(): { center: THREE.Vector3; spread: number; empty: boolean } {
    const us = this.world.units.filter((u) => this.visible(u));
    if (!us.length) return { center: new THREE.Vector3(0, 0, 0), spread: 500, empty: true };
    let best: Unit = us[0];
    let bestScore = -1;
    for (const u of us) {
      let sc = 0;
      for (const o of us) {
        const d = Math.hypot(o.pos.x - u.pos.x, o.pos.y - u.pos.y);
        if (d > 350) continue;
        sc += (o.isSmall ? 0.5 : o.cls === 'capital' ? 3 : 1.5) * (o.team !== u.team ? 1.6 : 1);
        if (this.world.time - o.lastDamaged < 4) sc += 1;
      }
      sc *= rand(0.8, 1.2);
      if (sc > bestScore) {
        bestScore = sc;
        best = u;
      }
    }
    const c = new THREE.Vector3();
    let n = 0;
    const near = us.filter((o) => Math.hypot(o.pos.x - best.pos.x, o.pos.y - best.pos.y) < 400);
    for (const o of near) {
      c.x += o.pos.x;
      c.z += o.pos.y;
      n++;
    }
    c.divideScalar(Math.max(1, n));
    let spread = 120;
    for (const o of near) spread = Math.max(spread, Math.hypot(o.pos.x - c.x, o.pos.y - c.z));
    return { center: c, spread, empty: false };
  }
}

// ---------- letterbox + caption (DOM) ----------

/** The animated letterbox bars and caption over the canvas (#letterbox). */
export class Letterbox {
  private caption: HTMLElement;
  private hint: HTMLElement;
  private shown: string | null = null;
  private hintTimer = 0;

  constructor(private el: HTMLElement) {
    el.innerHTML = '<div class="lb-bar lb-top"><span class="lb-hint"></span></div><div class="lb-bar lb-bottom"><span class="lb-caption"></span></div>';
    this.caption = el.querySelector('.lb-caption')!;
    this.hint = el.querySelector('.lb-hint')!;
  }

  set(on: boolean, hint?: string) {
    this.el.classList.toggle('on', on);
    document.body.classList.toggle('cinematic', on);
    if (!on) this.setCaption(null);
    if (on && hint) {
      this.hint.textContent = hint;
      this.hint.classList.add('show');
      this.hintTimer = 3.5;
    }
  }

  update(dt: number, caption: string | null) {
    this.setCaption(caption);
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) this.hint.classList.remove('show');
    }
  }

  private setCaption(text: string | null) {
    if (text === this.shown) return;
    this.shown = text;
    // restart the fade so each cut gets a fresh caption reveal
    this.caption.classList.remove('show');
    this.caption.getBoundingClientRect(); // force a reflow
    this.caption.textContent = text ?? '';
    if (text) this.caption.classList.add('show');
  }
}
