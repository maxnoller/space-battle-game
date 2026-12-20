import { BUILDABLE, STATION_LEVELS, getDef, type Role, type Team } from './defs';
import { dist, type Vec2 } from './math';
import type { Unit } from './unit';
import type { Difficulty, World } from './world';

type Mode = 'buildup' | 'attack' | 'defend';

/** Skirmish opponent: expands to mining nodes, builds counters, attacks in waves and defends its base. */
export class AICommander {
  private timer = 2;
  private mode: Mode = 'buildup';
  private attackPower = 0;
  private attackTarget: Unit | null = null;
  private reissue = 0;
  private captureAssign = new Map<number, number>(); // unit id -> node id
  /** Next hull we're saving credits for. */
  private planned: Role | null = null;
  private readonly thresholdMult: number;
  private readonly smart: number;
  /** No attack waves before this time, so new players get to set up. */
  private readonly grace: number;

  constructor(
    private world: World,
    private team: Team,
    private difficulty: Difficulty,
  ) {
    this.thresholdMult = difficulty === 'easy' ? 1.3 : difficulty === 'hard' ? 0.8 : 1;
    this.smart = difficulty === 'easy' ? 0 : difficulty === 'hard' ? 1 : 0.5;
    this.grace = difficulty === 'easy' ? 240 : difficulty === 'hard' ? 90 : 150;
  }

  update(dt: number) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = this.difficulty === 'hard' ? 0.8 : 1.2;
    const ts = this.world.teams[this.team];
    if (!ts.station || ts.station.dead) return;
    this.produce();
    const army = this.world.units.filter((u) => u.team === this.team && !u.dead && u.def.speed > 0 && !u.hangarSpawn);
    this.capture(army);
    this.military(army);
    this.abilities();
  }

  private enemies(): Unit[] {
    return this.world.units.filter((u) => u.team !== this.team && !u.dead && u.visible[this.team]);
  }

  // ---------- Production ----------
  private produce() {
    const w = this.world;
    const ts = w.teams[this.team];
    const st = ts.station!;
    const next = STATION_LEVELS[st.level];
    const pendingUpgrade = ts.queue.some((q) => q.kind === 'upgrade');
    if (next && !pendingUpgrade) {
      const ready = st.level === 1 ? w.time > 70 || ts.credits > 2600 : w.time > 260 || ts.credits > 4500;
      if (ready && ts.credits >= next.upgradeCost) {
        w.queueUpgrade(this.team);
        return;
      }
      // save up for the upgrade once it's due (unless we're fighting off an attack)
      if (ready && ts.credits < next.upgradeCost && this.mode !== 'defend') return;
    }
    // keep every build bay busy, plus one item waiting
    if (ts.queue.length > w.buildBays(this.team)) return;

    // hangar-launched defenders don't count: building interceptors to chase them never ends
    const enemy = this.enemies().filter((u) => !u.hangarSpawn);
    const count = (pred: (u: Unit) => boolean) => enemy.filter(pred).length;
    const nSmall = count((u) => u.isSmall) / 4;
    const nCorv = count((u) => u.cls === 'corvette');
    const nBig = count((u) => u.cls === 'frigate' || u.cls === 'capital');

    const weights: Partial<Record<Role, number>> = {
      interceptor: 2 + nSmall * 0.8,
      bomber: 1.5 + nBig * 1.2,
      corvette: 1.5 + nSmall * 1.0,
      frigate: 3 + nCorv * 1.0,
      cruiser: 2.5 + nBig * 0.4,
      battleship: 1.5 + nBig * 0.3,
    };
    // diminishing returns on what we already field, so the fleet stays mixed
    const own = new Map<Role, number>();
    const seenSquads = new Set<unknown>();
    for (const u of w.units) {
      if (u.team !== this.team || u.dead || u.hangarSpawn || u.isStructure) continue;
      const key = u.squad ?? u;
      if (seenSquads.has(key)) continue;
      seenSquads.add(key);
      own.set(u.role, (own.get(u.role) ?? 0) + 1);
    }
    for (const q of ts.queue) if (q.kind === 'unit') own.set(q.role, (own.get(q.role) ?? 0) + 1);
    // Decide what we want next among unlocked hulls, then save up for it. Buying whatever
    // is affordable right now only ever produces fighters.
    if (this.planned) {
      const chk = w.canBuild(this.team, this.planned);
      if (chk.ok) {
        w.queueUnit(this.team, this.planned);
        this.planned = null;
        return;
      }
      if (chk.reason !== 'Not enough credits') this.planned = null;
      else {
        // under attack: don't sit on credits, buy the best thing we can afford now
        if (this.mode === 'defend') this.buyAffordable();
        return;
      }
    }
    const level = st.level;
    const popLeft = w.popCap(this.team) - w.popUsed(this.team);
    const options: [Role, number][] = [];
    let total = 0;
    for (const role of BUILDABLE) {
      const def = getDef(ts.faction, role);
      if (def.tier > level || def.pop > popLeft) continue;
      const wgt = (weights[role] ?? 1) / (1 + (own.get(role) ?? 0) * 0.6);
      options.push([role, wgt]);
      total += wgt;
    }
    if (!options.length) return;
    let r = w.rng.next() * total;
    for (const [role, wgt] of options) {
      r -= wgt;
      if (r <= 0) {
        this.planned = role;
        return;
      }
    }
  }

  private buyAffordable() {
    const w = this.world;
    for (const role of [...BUILDABLE].reverse()) {
      if (w.canBuild(this.team, role).ok) {
        w.queueUnit(this.team, role);
        return;
      }
    }
  }

  // ---------- Expansion ----------
  private capture(army: Unit[]) {
    const w = this.world;
    for (const [uid, nid] of this.captureAssign) {
      const u = w.get(uid);
      const node = w.nodes[nid];
      if (!u || node.owner !== null) this.captureAssign.delete(uid);
    }
    const busyNodes = new Set(this.captureAssign.values());
    const station = w.teams[this.team].station!;
    const free = army.filter(
      (u) => !this.captureAssign.has(u.id) && (u.cls === 'corvette' || u.cls === 'fighter' || u.cls === 'frigate'),
    );
    const nodes = w.nodes
      .filter((n) => n.owner === null && !busyNodes.has(n.id))
      .sort((a, b) => dist(a.pos, station.pos) - dist(b.pos, station.pos));
    for (const node of nodes.slice(0, 2)) {
      // don't send lone scouts into a contested node held by enemy ships
      const danger = this.enemies().filter((e) => !e.isStructure && dist(e.pos, node.pos) < 300).length;
      if (danger > 2) continue;
      let best: Unit | null = null;
      let bd = Infinity;
      for (const u of free) {
        if (this.captureAssign.has(u.id)) continue;
        const d = dist(u.pos, node.pos);
        if (d < bd) {
          bd = d;
          best = u;
        }
      }
      if (!best) return;
      const group = best.squad ? best.squad.alive() : [best];
      for (const g of group) this.captureAssign.set(g.id, node.id);
      w.commandMove(group, node.pos.x, node.pos.y, true);
    }
  }

  // ---------- Fleet ----------
  private power(units: Unit[]): number {
    let p = 0;
    for (const u of units) p += u.def.cost / Math.max(1, u.def.squadSize);
    return p;
  }

  private military(army: Unit[]) {
    const w = this.world;
    const station = w.teams[this.team].station!;
    const fleet = army.filter((u) => !this.captureAssign.has(u.id));
    const enemy = this.enemies().filter((e) => !e.isStructure);
    const myMines = w.nodes.filter((n) => n.owner === this.team).map((n) => n.pos);

    const threats = enemy.filter(
      (e) => dist(e.pos, station.pos) < 750 || myMines.some((m) => dist(m, e.pos) < 280),
    );
    if (threats.length) {
      const c = centroid(threats.map((t) => t.pos));
      const defenders = threats.some((t) => dist(t.pos, station.pos) < 750) ? army : fleet;
      if (this.mode !== 'defend' || this.reissue <= 0) {
        w.commandMove(defenders.filter((u) => u.order.type !== 'attack'), c.x, c.y, true);
        this.reissue = 5;
      }
      this.reissue -= 1;
      this.mode = 'defend';
      this.focusFire(defenders);
      return;
    }
    if (this.mode === 'defend') this.mode = 'buildup';

    const power = this.power(fleet);
    const ts = w.teams[this.team];
    if (this.mode === 'attack') {
      if (power < this.attackPower * 0.35 || fleet.length === 0) {
        this.mode = 'buildup';
        w.commandMove(fleet, ts.rally.x, ts.rally.y, false);
        return;
      }
      if (!this.attackTarget || this.attackTarget.dead) this.attackTarget = this.pickTarget();
      this.reissue -= 1;
      if (this.attackTarget && this.reissue <= 0) {
        this.reissue = 6;
        const t = this.attackTarget.pos;
        w.commandMove(fleet.filter((u) => u.order.type !== 'attack'), t.x, t.y, true);
      }
      this.focusFire(fleet);
      return;
    }
    // build-up: gather at the rally point and wait for a big enough fleet
    const threshold = (2600 + w.time * 6) * this.thresholdMult;
    const nearCap = w.popUsed(this.team) >= w.popCap(this.team) - 2;
    if (w.time > this.grace && (power >= threshold || (nearCap && power > 1500))) {
      this.mode = 'attack';
      this.attackPower = power;
      this.attackTarget = this.pickTarget();
      this.reissue = 0;
      return;
    }
    const idle = fleet.filter((u) => u.order.type === 'idle' && dist(u.pos, ts.rally) > 200);
    if (idle.length) w.commandMove(idle, ts.rally.x, ts.rally.y, false);
  }

  private pickTarget(): Unit | null {
    const w = this.world;
    const station = w.teams[this.team].station!;
    const foe = (this.team === 0 ? 1 : 0) as Team;
    const mines = w.nodes
      .filter((n) => n.owner === foe && n.platform && !n.platform.dead)
      .map((n) => n.platform!)
      .sort((a, b) => dist(a.pos, station.pos) - dist(b.pos, station.pos));
    // raid the nearest enemy mine first unless we're strong, then go for the station
    if (mines.length && w.rng.next() < 0.6) return mines[0];
    return w.teams[foe].station;
  }

  /** Big ships knock out shield generators first; bombers go after capital ships. */
  private focusFire(units: Unit[]) {
    const w = this.world;
    if (this.smart <= 0 || w.rng.next() > this.smart) return;
    for (const u of units) {
      if (u.order.type === 'attack') continue;
      const bigShip = u.cls === 'frigate' || u.cls === 'capital';
      const bomber = u.cls === 'bomber';
      if (!bigShip && !bomber) continue;
      const range = bomber ? 500 : 450;
      let target: Unit | null = null;
      let bd = Infinity;
      for (const e of u.nearby) {
        if (e.dead || !e.hasHardpoints) continue;
        const d = dist(e.pos, u.pos);
        if (d < range && d < bd) {
          bd = d;
          target = e;
        }
      }
      if (!target) continue;
      let hp: number | null = null;
      const shieldGen = target.hardpoints.findIndex((h) => h.def.kind === 'shield' && h.alive);
      if (!bomber && shieldGen >= 0 && target.shields > 0) hp = shieldGen;
      else {
        const wpn = target.hardpoints.findIndex((h) => h.def.kind === 'weapon' && h.alive);
        if (wpn >= 0) hp = wpn;
      }
      const group = u.squad ? u.squad.alive() : [u];
      w.commandAttack(group, target, hp);
    }
  }

  private abilities() {
    const w = this.world;
    for (const u of w.units) {
      if (u.team !== this.team || u.dead) continue;
      for (const a of u.abilities) {
        if (a.cd > 0) continue;
        const enemies = u.nearby;
        switch (a.id) {
          case 'boost':
            if (u.order.type === 'attack' || (u.engage && dist(u.engage.pos, u.pos) > 200)) w.useAbility([u], 'boost');
            break;
          case 'barrage':
            if (enemies.some((e) => !e.isSmall && dist(e.pos, u.pos) < 160)) w.useAbility([u], 'barrage');
            break;
          case 'powerWeapons':
            if (enemies.filter((e) => dist(e.pos, u.pos) < 300).length >= 2) w.useAbility([u], 'powerWeapons');
            break;
          case 'powerShields':
            if (u.maxShields > 0 && u.shields < u.maxShields * 0.45) w.useAbility([u], 'powerShields');
            break;
          case 'tractor': {
            const t = enemies.find((e) => (e.cls === 'corvette' || e.cls === 'frigate') && dist(e.pos, u.pos) < 300);
            if (t) w.useAbility([u], 'tractor', t);
            break;
          }
          case 'ionPulse': {
            const n = enemies.filter((e) => !e.isSmall && e.shields > 200 && dist(e.pos, u.pos) < 330).length;
            if (n >= 2) w.useAbility([u], 'ionPulse');
            break;
          }
        }
      }
    }
  }
}

function centroid(ps: Vec2[]): Vec2 {
  let x = 0, y = 0;
  for (const p of ps) { x += p.x; y += p.y; }
  return { x: x / ps.length, y: y / ps.length };
}
