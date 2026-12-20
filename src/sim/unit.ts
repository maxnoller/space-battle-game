import type { AbilityId, FactionId, HardpointDef, Team, UnitDef, WeaponDef } from './defs';
import { localToWorld, type Vec2 } from './math';

/**
 * Ships given one move order together. Everyone paces itself to arrive when the slowest does,
 * so a mixed fleet moves as one instead of the fast hulls racing ahead.
 */
export interface Fleet {
  members: Unit[];
  /** world.time the ETA was last worked out */
  stamp: number;
  /** seconds until the slowest member arrives */
  eta: number;
}

export type Order =
  | { type: 'idle' }
  | { type: 'move'; x: number; y: number; attackMove: boolean; fleet?: Fleet }
  | { type: 'attack'; targetId: number; hardpoint: number | null };

export interface HardpointState {
  def: HardpointDef;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export interface WeaponState {
  def: WeaponDef;
  cd: number;
  /** Index into hardpoints, or -1 for weapons mounted on the hull. */
  hardpoint: number;
}

export interface AbilityState {
  id: AbilityId;
  cd: number;
}

export interface Effects {
  boost: number;
  barrage: number;
  powerWeapons: number;
  powerShields: number;
  tractored: number;
  ionized: number;
}

export class Squad {
  members: Unit[] = [];
  constructor(
    public id: number,
    public team: Team,
  ) {}
  alive(): Unit[] {
    return this.members.filter((m) => !m.dead);
  }
}

export class Unit {
  readonly id: number;
  def: UnitDef;
  team: Team;
  faction: FactionId;
  pos: Vec2;
  heading: number;
  speed = 0;
  alt: number;
  hull: number;
  maxHull: number;
  shields: number;
  maxShields: number;
  hardpoints: HardpointState[];
  weapons: WeaponState[];
  abilities: AbilityState[];
  effects: Effects = { boost: 0, barrage: 0, powerWeapons: 0, powerShields: 0, tractored: 0, ionized: 0 };
  order: Order = { type: 'idle' };
  guard: Vec2;
  squad: Squad | null = null;
  slot: Vec2 = { x: 0, y: 0 };
  /** Enemies within scan radius, refreshed periodically. */
  nearby: Unit[] = [];
  scanTimer = 0;
  /** Fighters too fast for their fleet circle this marker, which moves at the fleet's pace. */
  pace: Vec2 | null = null;
  /** Unit we are chasing without an explicit order (idle engage / attack-move). */
  engage: Unit | null = null;
  // Fighter strafing state
  strafe: 'approach' | 'break' = 'approach';
  breakPoint: Vec2 = { x: 0, y: 0 };
  breakTimer = 0;
  orbitPhase = Math.random() * Math.PI * 2;
  // Hangar
  hangarTimer = 10;
  hangarSquads: Squad[] = [];
  /** Launched from a hangar: doesn't count towards population. */
  hangarSpawn = false;
  /** Carrier this hangar-launched unit guards while idle. Any command releases it to guard where it ends up. */
  escort: Unit | null = null;
  level = 1;
  dead = false;
  visible: [boolean, boolean] = [true, true];
  lastDamaged = -999;
  inNebula = false;
  inAsteroids = false;
  /** Seconds since spawn, used for warp-in effects. */
  age = 0;

  constructor(id: number, def: UnitDef, team: Team, pos: Vec2, heading: number) {
    this.id = id;
    this.def = def;
    this.team = team;
    this.faction = def.faction;
    this.pos = { ...pos };
    this.heading = heading;
    this.alt = def.altitude + (def.cls === 'fighter' || def.cls === 'bomber' ? (Math.random() - 0.5) * 16 : 0);
    this.hull = this.maxHull = def.hull;
    this.shields = this.maxShields = def.shields;
    this.hardpoints = def.hardpoints.map((h) => ({ def: h, hp: h.hp, maxHp: h.hp, alive: true }));
    this.weapons = [];
    def.weapons.forEach((w) => this.weapons.push({ def: w, cd: Math.random() * w.cooldown, hardpoint: -1 }));
    def.hardpoints.forEach((h, i) =>
      h.weapons?.forEach((w) => this.weapons.push({ def: w, cd: Math.random() * w.cooldown, hardpoint: i })),
    );
    this.abilities = def.abilities.map((id) => ({ id, cd: 0 }));
    this.guard = { ...pos };
  }

  get cls() {
    return this.def.cls;
  }

  get role() {
    return this.def.role;
  }

  get isSmall(): boolean {
    return this.def.cls === 'fighter' || this.def.cls === 'bomber';
  }

  get isStructure(): boolean {
    return this.def.cls === 'structure';
  }

  get hasHardpoints(): boolean {
    return this.hardpoints.length > 0;
  }

  aliveHardpoints(): number {
    let n = 0;
    for (const h of this.hardpoints) if (h.alive) n++;
    return n;
  }

  hardpointAlive(kind: HardpointDef['kind']): boolean {
    let any = false;
    for (const h of this.hardpoints) {
      if (h.def.kind !== kind) continue;
      if (h.alive) return true;
      any = true;
    }
    return !any; // no hardpoint of this kind means the system can't be knocked out
  }

  /** Small enough to weave through asteroid fields (dodging single rocks) instead of routing around them. */
  get threadsAsteroids(): boolean {
    return this.def.speed > 0 && this.def.radius <= 10;
  }

  speedMult(): number {
    let m = 1;
    if (!this.hardpointAlive('engine')) m *= 0.3;
    if (this.effects.boost > 0) m *= 1.8;
    if (this.effects.tractored > 0) m = 0;
    if (this.inAsteroids && !this.threadsAsteroids) m *= 0.6;
    return m;
  }

  damageMult(): number {
    let m = 1;
    if (this.effects.powerWeapons > 0) m *= 1.5;
    if (this.isStructure) m *= 1 + 0.2 * (this.level - 1);
    return m;
  }

  evasion(): number {
    let e = this.def.evasion;
    if (this.inAsteroids && this.threadsAsteroids) e = Math.min(0.92, e + 0.15);
    return e;
  }

  hardpointWorld(i: number): Vec2 {
    const o = this.hardpoints[i].def.offset;
    return localToWorld(this.pos, this.heading, o[0], o[1]);
  }

  weaponWorld(w: WeaponState): Vec2 {
    if (w.hardpoint >= 0) return this.hardpointWorld(w.hardpoint);
    const m = w.def.mount;
    return m ? localToWorld(this.pos, this.heading, m[0], m[1]) : { ...this.pos };
  }
}
