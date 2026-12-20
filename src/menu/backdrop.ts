import type * as THREE from 'three';
import type { FactionId, Role, Team } from '../sim/defs';
import { MAP_ORRIN_GAP } from '../sim/map';
import type { Unit } from '../sim/unit';
import { World, type GameEvent } from '../sim/world';
import { GameView } from '../render/view';
import { perf } from '../ui/perf';

/** Anything that can drive the camera: the cinematic director, or the simple fallback below. */
export interface CameraDriver {
  start(): void;
  update(dt: number): void;
  onEvents(events: GameEvent[]): void;
  readonly caption: string | null;
}
export type DriverFactory = (camera: THREE.PerspectiveCamera, world: World) => CameraDriver;

/** Where the two fleets meet. Between the centre field and the northern rocks, so asteroids frame the fight. */
const FRONT = { x: 0, y: 420 };
/** Fleet value each side tries to keep on the field. */
const STRENGTH = 9000;
const MAX_UNITS = 70;

const WAVES: [Role, number][] = [
  ['interceptor', 3],
  ['bomber', 2],
  ['corvette', 3],
  ['frigate', 3],
  ['cruiser', 2],
  ['battleship', 1],
];

/** Slow orbit around the fight. Used until a better driver is plugged in. */
class OrbitDriver implements CameraDriver {
  private t = 0;
  private cx = FRONT.x;
  private cy = FRONT.y;
  caption: string | null = null;
  constructor(
    private camera: THREE.PerspectiveCamera,
    private world: World,
  ) {}
  start() {}
  onEvents() {}
  update(dt: number) {
    this.t += dt;
    let x = 0, y = 0, n = 0;
    for (const u of this.world.units) {
      if (u.dead || u.isStructure || Math.abs(u.pos.x) > 900) continue;
      x += u.pos.x; y += u.pos.y; n++;
    }
    if (n) {
      const k = Math.min(1, dt * 0.4);
      this.cx += (x / n - this.cx) * k;
      this.cy += (y / n - this.cy) * k;
    }
    const a = this.t * 0.05 + 0.6;
    const d = 620;
    this.camera.position.set(this.cx + Math.cos(a) * d, 150, this.cy + Math.sin(a) * d);
    this.camera.lookAt(this.cx, 0, this.cy);
  }
}

/**
 * An endless AI-vs-AI fleet battle for the main menu. No stations die and no one wins:
 * both sides get reinforcements that warp in whenever their fleet runs low.
 */
export class MenuBackdrop {
  readonly world: World;
  readonly view: GameView;
  private driver: CameraDriver;
  private running = true;
  private last = performance.now();
  private orderTimer = 0;
  private reinforceTimer = 0;
  private rngState = 1;
  /** Ships lost per team, for layouts that show live telemetry. */
  readonly losses: [number, number] = [0, 0];

  constructor(
    canvas: HTMLCanvasElement,
    driverFactory?: DriverFactory,
    factions: [FactionId, FactionId] = ['covenant', 'khar'],
  ) {
    const seed = (Math.random() * 1e9) | 0;
    this.rngState = seed || 1;
    this.world = new World(MAP_ORRIN_GAP, factions, 'normal', seed);
    // the starting squadrons sit at the stations; clear them and stage the set piece instead
    for (const u of this.world.units) if (!u.isStructure) u.dead = true;
    this.world.units = this.world.units.filter((u) => !u.dead);
    this.stageOpening();
    this.view = new GameView(canvas, this.world);
    this.driver = driverFactory?.(this.view.camera, this.world) ?? new OrbitDriver(this.view.camera, this.world);

    // run the sim a little so the first frame already has lasers in the air
    for (let i = 0; i < 160; i++) this.step(1 / 30);
    this.world.events = [];
    this.driver.start();
    perf.attach(this.view);
    requestAnimationFrame(this.frame);
  }

  get caption() {
    return this.driver.caption;
  }

  setDriver(factory: DriverFactory) {
    this.driver = factory(this.view.camera, this.world);
    this.driver.start();
  }

  resize() {
    this.view.resize();
  }

  destroy() {
    this.running = false;
    this.view.dispose();
  }

  private rand() {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  private side(team: Team) {
    return team === 0 ? -1 : 1;
  }

  private stageOpening() {
    for (const team of [0, 1] as Team[]) {
      const s = this.side(team);
      const heading = team === 0 ? 0 : Math.PI;
      const groups: [Role, number, number][] = [
        ['cruiser', 470, 0],
        ['frigate', 400, -110],
        ['frigate', 410, 120],
        ['corvette', 330, -170],
        ['corvette', 320, 60],
        ['interceptor', 250, -60],
        ['interceptor', 240, 150],
        ['bomber', 300, 200],
      ];
      for (const [role, dx, dy] of groups) {
        this.world.spawnGroup(role, team, { x: FRONT.x + s * dx, y: FRONT.y + dy }, heading);
      }
    }
    this.issueOrders();
  }

  private fleet(team: Team): Unit[] {
    return this.world.units.filter((u) => u.team === team && !u.dead && !u.isStructure && u.def.speed > 0);
  }

  private strength(team: Team) {
    let s = 0;
    for (const u of this.fleet(team)) if (!u.hangarSpawn) s += u.def.cost / Math.max(1, u.def.squadSize);
    return s;
  }

  private issueOrders() {
    for (const team of [0, 1] as Team[]) {
      const mine = this.fleet(team).filter((u) => !u.hangarSpawn);
      const foes = this.fleet((1 - team) as Team);
      let tx = FRONT.x, ty = FRONT.y;
      if (foes.length) {
        tx = 0; ty = 0;
        for (const f of foes) { tx += f.pos.x; ty += f.pos.y; }
        tx /= foes.length; ty /= foes.length;
      }
      // keep the fight in the arena: never chase anyone back to a station
      tx = Math.max(-650, Math.min(650, tx));
      ty = Math.max(FRONT.y - 300, Math.min(FRONT.y + 300, ty));
      const idle = mine.filter((u) => u.order.type === 'idle' || (u.order.type === 'move' && !u.engage));
      if (idle.length) this.world.commandMove(idle, tx, ty, true);
    }
  }

  private reinforce() {
    if (this.world.units.length > MAX_UNITS) return;
    for (const team of [0, 1] as Team[]) {
      if (this.strength(team) > STRENGTH) continue;
      let total = 0;
      for (const [, w] of WAVES) total += w;
      let r = this.rand() * total;
      let role: Role = 'corvette';
      for (const [ro, w] of WAVES) {
        r -= w;
        if (r <= 0) { role = ro; break; }
      }
      const s = this.side(team);
      const units = this.world.spawnGroup(
        role,
        team,
        { x: FRONT.x + s * (620 + this.rand() * 120), y: FRONT.y + (this.rand() - 0.5) * 420 },
        team === 0 ? 0 : Math.PI,
      );
      this.world.commandMove(units, FRONT.x, FRONT.y + (this.rand() - 0.5) * 200, true);
    }
  }

  private step(dt: number) {
    const w = this.world;
    this.orderTimer -= dt;
    this.reinforceTimer -= dt;
    if (this.orderTimer <= 0) {
      this.orderTimer = 3;
      this.issueOrders();
    }
    if (this.reinforceTimer <= 0) {
      this.reinforceTimer = 2.5;
      this.reinforce();
    }
    const seen = w.events.length;
    w.update(dt);
    for (const t of w.teams) {
      // stations are scenery here
      const st = t.station;
      if (st) {
        st.hull = st.maxHull;
        st.shields = st.maxShields;
      }
      t.queue.length = 0;
    }
    for (let i = seen; i < w.events.length; i++) {
      const e = w.events[i];
      if (e.type === 'explode') this.losses[e.team]++;
    }
    w.winner = null;
    for (const u of w.units) u.visible[0] = u.visible[1] = true;
  }

  private frame = (now: number) => {
    if (!this.running) return;
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (document.hidden) return;
    perf.frameStart(now);
    this.step(dt);
    perf.lap('sim');
    const events = this.world.events;
    this.world.events = [];
    this.driver.onEvents(events);
    this.driver.update(dt);
    perf.lap('input');
    this.view.handleEvents(events);
    this.view.sync(dt, new Set(), null, new Set());
    perf.lap('sync');
    this.view.render();
    perf.lap('render');
    perf.frameEnd();
  };
}
