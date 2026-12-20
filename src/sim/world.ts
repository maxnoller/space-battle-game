import { fieldRocks } from './rocks';
import {
  ABILITIES,
  ECONOMY,
  FACTIONS,
  FEATURES,
  STATION_LEVELS,
  getDef,
  type AbilityId,
  type FactionId,
  type Role,
  type Team,
  type WeaponDef,
  type WeaponKind,
} from './defs';
import { type MapDef } from './map';
import { Rng, clamp, dist, dist2, type Vec2 } from './math';
import { Squad, Unit, type Fleet } from './unit';
import { updateWeapons, updateProjectiles, scan } from './combat';
import { updateMovement, separate } from './movement';

type SelfAbility = 'boost' | 'barrage' | 'powerWeapons' | 'powerShields';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type QueueItem =
  | { kind: 'unit'; role: Role; progress: number; total: number; cost: number }
  | { kind: 'upgrade'; level: number; progress: number; total: number; cost: number };

export interface TeamState {
  team: Team;
  faction: FactionId;
  credits: number;
  incomeMult: number;
  queue: QueueItem[];
  station: Unit | null;
  rally: Vec2;
  stats: { built: number; lost: number; killed: number; creditsEarned: number };
}

export interface MineNode {
  id: number;
  pos: Vec2;
  owner: Team | null;
  platform: Unit | null;
  captureTeam: Team | null;
  capture: number;
  contested: boolean;
}

export interface Projectile {
  id: number;
  kind: WeaponKind;
  def: WeaponDef;
  team: Team;
  faction: FactionId;
  x: number;
  y: number;
  alt: number;
  alt0: number;
  alt1: number;
  tx: number;
  ty: number;
  dirX: number;
  dirY: number;
  traveled: number;
  total: number;
  targetId: number;
  hardpoint: number;
  damage: number;
  hit: boolean;
  dead: boolean;
}

export type GameEvent =
  | { type: 'fire'; kind: WeaponKind; x: number; y: number; team: Team }
  | { type: 'hit'; kind: WeaponKind; x: number; y: number; alt: number; shield: boolean; unitId: number; team: Team }
  | { type: 'explode'; x: number; y: number; alt: number; size: number; team: Team; unitId: number }
  | { type: 'hardpointLost'; unitId: number; index: number; x: number; y: number; alt: number }
  | { type: 'spawn'; unitId: number; hangar: boolean }
  | { type: 'ability'; unitId: number; ability: AbilityId; x: number; y: number; targetId?: number }
  | { type: 'message'; text: string; tone: 'good' | 'bad' | 'info' };

export class World {
  map: MapDef;
  rng: Rng;
  time = 0;
  units: Unit[] = [];
  squads: Squad[] = [];
  projectiles: Projectile[] = [];
  nodes: MineNode[] = [];
  teams: [TeamState, TeamState];
  events: GameEvent[] = [];
  winner: Team | null = null;
  /** Team whose point of view drives messages (the local player). */
  readonly player: Team = 0;
  private nextId = 1;
  private byId = new Map<number, Unit>();
  private fogTimer = 0;
  private msgCooldown = new Map<string, number>();

  constructor(map: MapDef, factions: [FactionId, FactionId], difficulty: Difficulty = 'normal', seed = 1) {
    this.map = map;
    this.rng = new Rng(seed);
    const aiMult = difficulty === 'easy' ? 0.7 : difficulty === 'hard' ? 1.35 : 1;
    this.teams = [0, 1].map((t) => ({
      team: t as Team,
      faction: factions[t],
      credits: ECONOMY.startCredits,
      incomeMult: t === 1 ? aiMult : 1,
      queue: [],
      station: null,
      rally: { x: 0, y: 0 },
      stats: { built: 0, lost: 0, killed: 0, creditsEarned: 0 },
    })) as unknown as [TeamState, TeamState];
    if (FEATURES.mining) map.nodes.forEach((p, i) =>
      this.nodes.push({ id: i, pos: { ...p }, owner: null, platform: null, captureTeam: null, capture: 0, contested: false }),
    );
    for (const t of [0, 1] as Team[]) this.setupTeam(t);
  }

  private setupTeam(team: Team) {
    const st = this.map.stations[team];
    const ts = this.teams[team];
    const station = this.spawn('station', team, { x: st.x, y: st.y }, st.heading);
    ts.station = station;
    const fwd = team === 0 ? 1 : -1;
    ts.rally = { x: st.x + fwd * 200, y: 0 };
    const start: [Role, number, number][] = [
      ['frigate', 160, 0],
      ['corvette', 140, -90],
      ['corvette', 140, 90],
      ['interceptor', 110, -150],
      ['interceptor', 110, 150],
      ['bomber', 90, 0],
    ];
    for (const [role, dx, dy] of start) {
      this.spawnGroup(role, team, { x: st.x + fwd * dx, y: st.y + dy }, st.heading);
    }
  }

  // ---------- Entity management ----------

  get(id: number): Unit | undefined {
    const u = this.byId.get(id);
    return u && !u.dead ? u : undefined;
  }

  spawn(role: Role, team: Team, pos: Vec2, heading: number): Unit {
    const def = getDef(this.teams[team].faction, role);
    const u = new Unit(this.nextId++, def, team, pos, heading);
    this.units.push(u);
    this.byId.set(u.id, u);
    return u;
  }

  /** Spawn a unit, or a whole squadron for fighter roles. Returns all members. */
  spawnGroup(role: Role, team: Team, pos: Vec2, heading: number, hangar = false): Unit[] {
    const def = getDef(this.teams[team].faction, role);
    if (def.squadSize <= 1) {
      const u = this.spawn(role, team, pos, heading);
      u.hangarSpawn = hangar;
      this.events.push({ type: 'spawn', unitId: u.id, hangar });
      return [u];
    }
    const squad = new Squad(this.nextId++, team);
    this.squads.push(squad);
    const out: Unit[] = [];
    for (let i = 0; i < def.squadSize; i++) {
      const a = (i / def.squadSize) * Math.PI * 2;
      const off = { x: Math.cos(a) * 9, y: Math.sin(a) * 9 };
      const u = this.spawn(role, team, { x: pos.x + off.x, y: pos.y + off.y }, heading);
      u.squad = squad;
      u.slot = off;
      u.hangarSpawn = hangar;
      squad.members.push(u);
      out.push(u);
      this.events.push({ type: 'spawn', unitId: u.id, hangar });
    }
    return out;
  }

  popUsed(team: Team): number {
    let n = 0;
    for (const u of this.units) {
      if (u.dead || u.team !== team || u.squad || u.hangarSpawn) continue;
      n += u.def.pop;
    }
    for (const s of this.squads) {
      if (s.team !== team) continue;
      const m = s.members.find((x) => !x.dead);
      if (m && !m.hangarSpawn) n += m.def.pop;
    }
    for (const q of this.teams[team].queue) {
      if (q.kind === 'unit') n += getDef(this.teams[team].faction, q.role).pop;
    }
    return n;
  }

  /** Queue items the station builds in parallel (one more per station level). */
  buildBays(team: Team): number {
    const st = this.teams[team].station;
    return STATION_LEVELS[(st?.level ?? 1) - 1].bays;
  }

  popCap(team: Team): number {
    const st = this.teams[team].station;
    return STATION_LEVELS[(st?.level ?? 1) - 1].popCap;
  }

  income(team: Team): number {
    let mines = 0;
    for (const n of this.nodes) if (n.owner === team) mines++;
    return (ECONOMY.baseIncome + mines * ECONOMY.mineIncome) * this.teams[team].incomeMult;
  }

  // ---------- Commands (used by both player input and AI) ----------

  /** Move a group, preserving its rough formation around the destination. */
  commandMove(units: Unit[], x: number, y: number, attackMove = false) {
    const movers = units.filter((u) => !u.dead && u.def.speed > 0);
    if (!movers.length) return;
    let cx = 0, cy = 0;
    for (const u of movers) { cx += u.pos.x; cy += u.pos.y; }
    cx /= movers.length; cy /= movers.length;
    let maxR = 1;
    for (const u of movers) maxR = Math.max(maxR, Math.hypot(u.pos.x - cx, u.pos.y - cy));
    const limit = clamp(40 + movers.length * 14, 60, 260);
    const scale = Math.min(1, limit / maxR);
    const fleet: Fleet | undefined = movers.length > 1 ? { members: movers, stamp: -1, eta: 0 } : undefined;
    for (const u of movers) {
      let ox = (u.pos.x - cx) * scale;
      let oy = (u.pos.y - cy) * scale;
      if (u.squad) {
        // keep squadmates clustered around their own centre
        const sq = u.squad.alive();
        let sx = 0, sy = 0;
        for (const m of sq) { sx += m.pos.x; sy += m.pos.y; }
        sx /= sq.length; sy /= sq.length;
        ox = (sx - cx) * scale + u.slot.x;
        oy = (sy - cy) * scale + u.slot.y;
      }
      const p = u.threadsAsteroids
        ? this.passable({ x: x + ox, y: y + oy }, u.def.radius + 4, true)
        : this.passable({ x: x + ox, y: y + oy }, u.def.radius + 20);
      u.order = { type: 'move', x: p.x, y: p.y, attackMove, fleet };
      u.engage = null;
      u.escort = null;
      u.pace = null;
    }
  }

  commandAttack(units: Unit[], target: Unit, hardpoint: number | null = null) {
    for (const u of units) {
      if (u.dead || u === target) continue;
      u.order = { type: 'attack', targetId: target.id, hardpoint };
      u.engage = null;
      u.escort = null;
      u.pace = null;
      u.strafe = 'approach';
    }
  }

  commandStop(units: Unit[]) {
    for (const u of units) {
      if (u.dead) continue;
      u.order = { type: 'idle' };
      u.guard = { ...u.pos };
      u.engage = null;
      u.escort = null;
      u.pace = null;
    }
  }

  /** Trigger an ability on every unit in the list that has it ready. Returns how many fired. */
  useAbility(units: Unit[], id: AbilityId, target?: Unit): number {
    const def = ABILITIES[id];
    let fired = 0;
    for (const u of units) {
      if (u.dead) continue;
      const st = u.abilities.find((a) => a.id === id);
      if (!st || st.cd > 0) continue;
      if (def.targeted) {
        if (!target || target.dead || target.team === u.team) continue;
        if (target.cls === 'capital' || target.isStructure) continue;
        if (dist(u.pos, target.pos) > (def.range ?? 300) + target.def.radius) continue;
        target.effects.tractored = def.duration;
        this.events.push({ type: 'ability', unitId: u.id, ability: id, x: u.pos.x, y: u.pos.y, targetId: target.id });
      } else if (id === 'ionPulse') {
        const r = def.radius ?? 350;
        for (const e of this.units) {
          if (e.dead || e.team === u.team) continue;
          if (dist2(e.pos, u.pos) > r * r) continue;
          e.shields = 0;
          e.effects.ionized = def.duration;
        }
        this.events.push({ type: 'ability', unitId: u.id, ability: id, x: u.pos.x, y: u.pos.y });
      } else {
        u.effects[id as SelfAbility] = def.duration;
        this.events.push({ type: 'ability', unitId: u.id, ability: id, x: u.pos.x, y: u.pos.y });
      }
      st.cd = def.cooldown;
      fired++;
      // a squadron triggers once as a group: give every member the same cooldown/effect
      if (u.squad) {
        for (const m of u.squad.alive()) {
          const ms = m.abilities.find((a) => a.id === id);
          if (ms) ms.cd = def.cooldown;
          if (!def.targeted && id !== 'ionPulse') m.effects[id as SelfAbility] = def.duration;
        }
      }
    }
    return fired;
  }

  canBuild(team: Team, role: Role): { ok: boolean; reason?: string } {
    const ts = this.teams[team];
    const def = getDef(ts.faction, role);
    const lvl = ts.station?.level ?? 0;
    if (!ts.station || ts.station.dead) return { ok: false, reason: 'No station' };
    if (def.tier > lvl) return { ok: false, reason: `Requires station level ${def.tier}` };
    if (ts.credits < def.cost) return { ok: false, reason: 'Not enough credits' };
    if (ts.queue.length >= ECONOMY.maxQueue) return { ok: false, reason: 'Queue full' };
    if (this.popUsed(team) + def.pop > this.popCap(team)) return { ok: false, reason: 'Population cap reached' };
    return { ok: true };
  }

  queueUnit(team: Team, role: Role): boolean {
    if (!this.canBuild(team, role).ok) return false;
    const ts = this.teams[team];
    const def = getDef(ts.faction, role);
    ts.credits -= def.cost;
    ts.queue.push({ kind: 'unit', role, progress: 0, total: def.buildTime, cost: def.cost });
    return true;
  }

  nextUpgrade(team: Team) {
    const st = this.teams[team].station;
    if (!st) return null;
    const pending = this.teams[team].queue.some((q) => q.kind === 'upgrade');
    const next = STATION_LEVELS[st.level];
    if (!next || pending) return null;
    return next;
  }

  queueUpgrade(team: Team): boolean {
    const next = this.nextUpgrade(team);
    const ts = this.teams[team];
    if (!next || ts.credits < next.upgradeCost || ts.queue.length >= ECONOMY.maxQueue) return false;
    ts.credits -= next.upgradeCost;
    ts.queue.push({ kind: 'upgrade', level: next.level, progress: 0, total: next.upgradeTime, cost: next.upgradeCost });
    return true;
  }

  cancelQueue(team: Team, index: number) {
    const ts = this.teams[team];
    const item = ts.queue[index];
    if (!item) return;
    ts.credits += item.cost;
    ts.queue.splice(index, 1);
  }

  setRally(team: Team, p: Vec2) {
    this.teams[team].rally = this.passable(p, 60);
  }

  // ---------- Simulation ----------

  update(dt: number) {
    if (this.winner !== null) return;
    this.time += dt;
    for (const [k, v] of this.msgCooldown) if (v <= this.time) this.msgCooldown.delete(k);

    this.updateEconomy(dt);
    this.updateCapture(dt);

    for (const u of this.units) {
      if (u.dead) continue;
      u.age += dt;
      this.updateStatus(u, dt);
      scan(this, u, dt);
      updateMovement(this, u, dt);
      updateWeapons(this, u, dt);
      this.updateHangar(u, dt);
    }
    separate(this);
    updateProjectiles(this, dt);

    this.fogTimer -= dt;
    if (this.fogTimer <= 0) {
      this.fogTimer = 0.25;
      this.updateFog();
    }
    this.cleanup();
  }

  private updateStatus(u: Unit, dt: number) {
    const fx = u.effects;
    for (const k in fx) {
      const key = k as keyof typeof fx;
      if (fx[key] > 0) fx[key] = Math.max(0, fx[key] - dt);
    }
    for (const a of u.abilities) if (a.cd > 0) a.cd = Math.max(0, a.cd - dt);

    u.inNebula = this.map.nebulae.some((n) => dist2(n, u.pos) < n.r * n.r);
    u.inAsteroids = this.map.asteroids.some((n) => dist2(n, u.pos) < n.r * n.r);

    if (u.maxShields > 0) {
      if (u.inNebula || !u.hardpointAlive('shield')) {
        u.shields = Math.max(0, u.shields - u.maxShields * 0.6 * dt);
      } else if (fx.ionized <= 0 && fx.powerWeapons <= 0) {
        let regen = u.def.shieldRegen * (fx.powerShields > 0 ? 4 : 1);
        if (this.time - u.lastDamaged < 3) regen *= 0.5;
        u.shields = Math.min(u.maxShields, u.shields + regen * dt);
      }
    }
    // Asteroid impacts grind down big hulls that move through a field
    if (u.inAsteroids && !u.threadsAsteroids && !u.isStructure && u.speed > 2) {
      u.hull -= u.maxHull * 0.006 * dt;
      if (this.rng.next() < dt * 1.5) {
        const r = u.def.radius;
        this.events.push({
          type: 'hit', kind: 'laser', shield: false, unitId: u.id, team: u.team, alt: u.alt,
          x: u.pos.x + this.rng.range(-r, r) * 0.6, y: u.pos.y + this.rng.range(-r, r) * 0.6,
        });
      }
      if (u.hull <= 0) this.kill(u, null);
    }
  }

  private updateHangar(u: Unit, dt: number) {
    const h = u.def.hangar;
    if (!h || !u.hardpointAlive('hangar')) return;
    u.hangarSquads = u.hangarSquads.filter((s) => s.alive().length > 0);
    if (u.hangarSquads.length >= h.maxSquads) return;
    u.hangarTimer -= dt;
    if (u.hangarTimer > 0) return;
    u.hangarTimer = h.interval;
    const idx = u.hardpoints.findIndex((hp) => hp.def.kind === 'hangar' && hp.alive);
    const p = idx >= 0 ? u.hardpointWorld(idx) : u.pos;
    const members = this.spawnGroup(h.role, u.team, p, u.heading, true);
    if (members[0]?.squad) u.hangarSquads.push(members[0].squad);
    for (const m of members) {
      m.escort = u;
      m.guard = { ...u.pos };
    }
  }

  private updateEconomy(dt: number) {
    for (const ts of this.teams) {
      if (!ts.station || ts.station.dead) continue;
      const inc = this.income(ts.team) * dt;
      ts.credits += inc;
      ts.stats.creditsEarned += inc;
      // the first `bays` items in the queue are built side by side
      const bays = this.buildBays(ts.team);
      for (let i = 0, busy = 0; i < ts.queue.length && busy < bays; busy++) {
        const item = ts.queue[i];
        item.progress += dt;
        if (item.progress < item.total) {
          i++;
          continue;
        }
        ts.queue.splice(i, 1);
        if (item.kind === 'unit') {
          this.deliver(ts, item.role);
        } else {
          const st = ts.station;
          st.level = item.level;
          const add = st.maxHull * 0.2;
          st.maxHull += add;
          st.hull = Math.min(st.maxHull, st.hull + add + st.maxHull * 0.15);
          if (ts.team === this.player) this.message(`Station upgraded to level ${item.level}: ${STATION_LEVELS[item.level - 1].bays} ships can now be built at once`, 'good');
        }
      }
    }
  }

  private deliver(ts: TeamState, role: Role) {
    const st = ts.station!;
    const toCenter = Math.atan2(-st.pos.y, -st.pos.x);
    const r = st.def.radius + 30;
    const pos = {
      x: st.pos.x + Math.cos(toCenter) * r + this.rng.range(-40, 40),
      y: st.pos.y + Math.sin(toCenter) * r + this.rng.range(-60, 60),
    };
    const units = this.spawnGroup(role, ts.team, pos, toCenter);
    ts.stats.built++;
    this.commandMove(units, ts.rally.x + this.rng.range(-30, 30), ts.rally.y + this.rng.range(-30, 30));
    if (ts.team === this.player) this.message(`${units[0].def.name} ready`, 'info');
  }

  private updateCapture(dt: number) {
    const R2 = ECONOMY.captureRadius * ECONOMY.captureRadius;
    for (const n of this.nodes) {
      if (n.owner !== null) {
        if (!n.platform || n.platform.dead) {
          n.owner = null;
          n.platform = null;
          n.capture = 0;
          n.captureTeam = null;
        }
        continue;
      }
      let present = [false, false];
      for (const u of this.units) {
        if (u.dead || u.isStructure) continue;
        if (dist2(u.pos, n.pos) < R2) present[u.team] = true;
      }
      n.contested = present[0] && present[1];
      if (n.contested) continue;
      const team: Team | null = present[0] ? 0 : present[1] ? 1 : null;
      if (team === null) {
        n.capture = Math.max(0, n.capture - dt * 0.5);
        if (n.capture === 0) n.captureTeam = null;
        continue;
      }
      if (n.captureTeam !== team) {
        n.capture = Math.max(0, n.capture - dt * 2);
        if (n.capture === 0) n.captureTeam = team;
        continue;
      }
      n.capture += dt;
      if (n.capture >= ECONOMY.captureTime) {
        n.owner = team;
        n.platform = this.spawn('mine', team, n.pos, this.rng.range(0, Math.PI * 2));
        n.capture = 0;
        n.captureTeam = null;
        if (team === this.player) this.message('Mining platform established', 'good');
        else this.message('Enemy established a mining platform', 'bad', 'enemy-mine');
      }
    }
  }

  private updateFog() {
    for (const t of [0, 1] as Team[]) {
      const eyes = this.units.filter((u) => !u.dead && u.team === t);
      for (const u of this.units) {
        if (u.dead) continue;
        if (u.team === t || u.isStructure) {
          u.visible[t] = true;
          continue;
        }
        let seen = false;
        for (const e of eyes) {
          const r = e.def.sensor + u.def.radius;
          if (dist2(e.pos, u.pos) < r * r) {
            seen = true;
            break;
          }
        }
        u.visible[t] = seen;
      }
    }
  }

  kill(u: Unit, killer: Team | null) {
    if (u.dead) return;
    u.dead = true;
    u.hull = 0;
    this.events.push({ type: 'explode', x: u.pos.x, y: u.pos.y, alt: u.alt, size: u.def.radius, team: u.team, unitId: u.id });
    const ts = this.teams[u.team];
    if (!u.isSmall || !u.squad || u.squad.alive().length === 0) {
      if (!u.hangarSpawn) ts.stats.lost++;
      if (killer !== null && !u.hangarSpawn) this.teams[killer].stats.killed++;
    }
    if (u.role === 'station') {
      this.winner = u.team === 0 ? 1 : 0;
      return;
    }
    if (u.team === this.player && !u.isSmall && !u.hangarSpawn) {
      this.message(`${u.def.name} destroyed`, 'bad');
    } else if (u.team !== this.player && (u.cls === 'capital' || u.cls === 'frigate')) {
      this.message(`Enemy ${u.def.name} destroyed`, 'good');
    }
  }

  message(text: string, tone: 'good' | 'bad' | 'info', key?: string, cooldown = 8) {
    if (key) {
      if (this.msgCooldown.has(key)) return;
      this.msgCooldown.set(key, this.time + cooldown);
    }
    this.events.push({ type: 'message', text, tone });
  }

  private cleanup() {
    if (this.units.some((u) => u.dead)) {
      for (const u of this.units) if (u.dead) this.byId.delete(u.id);
      this.units = this.units.filter((u) => !u.dead);
      this.squads = this.squads.filter((s) => s.members.some((m) => !m.dead));
    }
    if (this.projectiles.some((p) => p.dead)) this.projectiles = this.projectiles.filter((p) => !p.dead);
  }

  /**
   * Move a point out of any asteroid field (plus clearance), then into the map.
   * With `thread`, only solid rocks count: small craft may park inside a field.
   */
  passable(p: Vec2, clearance = 30, thread = false): Vec2 {
    let q = { ...p };
    if (thread) {
      for (const field of fieldRocks(this.map)) {
        for (const r of field) {
          if (!r.r) continue;
          const R = r.r + clearance;
          const dx = q.x - r.x, dy = q.y - r.y;
          const d = Math.hypot(dx, dy);
          if (d >= R) continue;
          const nx = d > 0.01 ? dx / d : 1, ny = d > 0.01 ? dy / d : 0;
          q = { x: r.x + nx * R, y: r.y + ny * R };
        }
      }
      return this.clampToMap(q);
    }
    for (const c of this.map.asteroids) {
      const R = c.r + clearance;
      const dx = q.x - c.x, dy = q.y - c.y;
      const d = Math.hypot(dx, dy);
      if (d >= R) continue;
      const nx = d > 0.01 ? dx / d : 1, ny = d > 0.01 ? dy / d : 0;
      q = { x: c.x + nx * R, y: c.y + ny * R };
    }
    return this.clampToMap(q);
  }

  clampToMap(p: Vec2): Vec2 {
    return {
      x: clamp(p.x, -this.map.halfWidth, this.map.halfWidth),
      y: clamp(p.y, -this.map.halfHeight, this.map.halfHeight),
    };
  }

  allocId(): number {
    return this.nextId++;
  }

  factionName(team: Team) {
    return FACTIONS[this.teams[team].faction].name;
  }
}
