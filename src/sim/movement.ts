import { clamp, dist, wrapAngle, type Vec2 } from './math';
import type { Order, Unit } from './unit';
import type { World } from './world';
import type { Circle } from './map';
import { fieldRocks, type Rock } from './rocks';

/** Asteroid fields of the current map: big ships steer around them, small craft weave through. */
let terrain: Circle[] = [];
/** Solid rocks of each field (same index as `terrain`). */
let rocks: Rock[][] = [];

/** Clearance a hull keeps from the edge of an asteroid field. */
function clearance(u: Unit): number {
  return u.def.radius * 0.8 + (u.isSmall ? 8 : 14);
}

/**
 * Where to steer so the straight line to (tx, ty) doesn't cross an asteroid field.
 * If the path is blocked, aim for a point just outside the first field in the way,
 * on the side the path already leans towards. Re-evaluated every tick, so ships
 * arc smoothly around the field and then head straight for the target.
 */
function avoidTerrain(u: Unit, tx: number, ty: number): Vec2 {
  if (u.threadsAsteroids) return avoidRocks(u, tx, ty);
  const px = u.pos.x, py = u.pos.y;
  const dx = tx - px, dy = ty - py;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1) return { x: tx, y: ty };
  const margin = clearance(u);
  let hit: Circle | null = null;
  let hitT = Infinity;
  let cx = 0, cy = 0;
  for (const c of terrain) {
    const R = c.r + margin;
    const t = clamp(((c.x - px) * dx + (c.y - py) * dy) / len2, 0, 1);
    const qx = px + dx * t, qy = py + dy * t;
    if ((qx - c.x) ** 2 + (qy - c.y) ** 2 < R * R && t < hitT) {
      hit = c;
      hitT = t;
      cx = qx;
      cy = qy;
    }
  }
  if (!hit) return { x: tx, y: ty };
  let nx = cx - hit.x, ny = cy - hit.y;
  let nl = Math.hypot(nx, ny);
  if (nl < 1) {
    // heading straight at the centre: pick the side perpendicular to the path
    nx = -dy;
    ny = dx;
    nl = Math.hypot(nx, ny);
  }
  const out = hit.r + margin + 30;
  return { x: hit.x + (nx / nl) * out, y: hit.y + (ny / nl) * out };
}

/** Last dodge angle per unit, so small craft commit to a side instead of dithering. */
const dodgeMemory = new WeakMap<Unit, number>();
const DODGE_OFFSETS = [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8, 1.1, -1.1, 1.5, -1.5, 2, -2];
const _near: Rock[] = [];

/**
 * Small craft inside (or entering) a field: feel ahead along a fan of headings
 * around the desired one and take the closest heading that is clear of solid rocks
 * for the look-ahead distance. Handles rock clusters that a single detour can't.
 */
function avoidRocks(u: Unit, tx: number, ty: number): Vec2 {
  const px = u.pos.x, py = u.pos.y;
  const len = Math.hypot(tx - px, ty - py);
  if (len < 1) return { x: tx, y: ty };
  const look = Math.min(len, 24 + u.speed * 0.9);
  const pad = u.def.radius + 3;
  _near.length = 0;
  for (let i = 0; i < terrain.length; i++) {
    const f = terrain[i];
    if (Math.hypot(f.x - px, f.y - py) > f.r + look + 20) continue;
    for (const r of rocks[i]) {
      if (r.r && Math.hypot(r.x - px, r.y - py) < look + r.r + pad) _near.push(r);
    }
  }
  if (!_near.length) {
    dodgeMemory.delete(u);
    return { x: tx, y: ty };
  }
  /** How far we can fly along (cx, cy) before touching a rock. */
  const free = (cx: number, cy: number) => {
    let best = look;
    for (const r of _near) {
      const rx = r.x - px, ry = r.y - py;
      const t = rx * cx + ry * cy;
      if (t < 0) continue; // behind us: the push-out handles overlaps
      const lat = Math.abs(rx * -cy + ry * cx);
      const R = r.r + pad;
      if (lat >= R) continue;
      best = Math.min(best, Math.max(0, t - Math.sqrt(R * R - lat * lat)));
    }
    return best;
  };
  const base = Math.atan2(ty - py, tx - px);
  const prev = dodgeMemory.get(u) ?? 0;
  let pick = 0;
  let pickCost = Infinity;
  let fallback = 0;
  let fallbackFree = -1;
  for (const off of DODGE_OFFSETS) {
    const a = base + off;
    const f = free(Math.cos(a), Math.sin(a));
    if (f > fallbackFree) {
      fallbackFree = f;
      fallback = off;
    }
    if (f < look) continue;
    // prefer small deviations, and staying on the side we already committed to
    const cost = Math.abs(off) + (prev !== 0 && off !== 0 && Math.sign(off) !== Math.sign(prev) ? 0.6 : 0);
    if (cost < pickCost) {
      pickCost = cost;
      pick = off;
    }
  }
  const off = pickCost < Infinity ? pick : fallback;
  dodgeMemory.set(u, off);
  if (off === 0) return { x: tx, y: ty };
  const a = base + off;
  return { x: px + Math.cos(a) * look, y: py + Math.sin(a) * look };
}

const standoffCache = new WeakMap<object, number>();

/** Range a big ship tries to hold from its target: just inside its main (non-flak) guns. */
function standoff(u: Unit): number {
  let r = standoffCache.get(u.def);
  if (r === undefined) {
    let min = Infinity;
    let max = 0;
    for (const w of u.weapons) {
      if (w.def.kind === 'flak') continue;
      min = Math.min(min, w.def.range);
      max = Math.max(max, w.def.range);
    }
    r = min === Infinity ? 150 : min * 0.85;
    if (max === 0) r = 150;
    standoffCache.set(u.def, r);
  }
  return r;
}

function maxRange(u: Unit): number {
  let m = 0;
  for (const w of u.weapons) {
    if (w.hardpoint >= 0 && !u.hardpoints[w.hardpoint].alive) continue;
    m = Math.max(m, w.def.range);
  }
  return m;
}

function setIdle(u: Unit) {
  u.order = { type: 'idle' };
  u.guard = { ...u.pos };
  u.engage = null;
  u.pace = null;
}

/** Top speed this unit can actually make right now (never 0, so ETAs stay finite). */
function topSpeed(u: Unit) {
  return u.def.speed * Math.max(0.3, u.speedMult());
}

/**
 * Speed that gets `u` to its move point when the slowest member of its fleet gets to its own,
 * so a mixed group arrives together. Infinity when the unit moves alone.
 */
function fleetPace(world: World, u: Unit, o: Extract<Order, { type: 'move' }>): number {
  const f = o.fleet;
  if (!f) return Infinity;
  if (f.stamp !== world.time) {
    f.stamp = world.time;
    f.eta = 0;
    for (const m of f.members) {
      const mo = m.order;
      if (m.dead || mo.type !== 'move' || mo.fleet !== f) continue;
      const p = m.pace ?? m.pos;
      f.eta = Math.max(f.eta, Math.hypot(mo.x - p.x, mo.y - p.y) / topSpeed(m));
    }
  }
  if (f.eta <= 0.05) return Infinity;
  const p = u.pace ?? u.pos;
  return Math.hypot(o.x - p.x, o.y - p.y) / f.eta;
}

function steerTo(u: Unit, tx: number, ty: number, dt: number, factor: number, arrive: boolean, cap = Infinity) {
  // braking uses the real distance to the goal; heading follows the terrain-free route
  const d = Math.hypot(tx - u.pos.x, ty - u.pos.y);
  const aim = avoidTerrain(u, tx, ty);
  const desired = Math.atan2(aim.y - u.pos.y, aim.x - u.pos.x);
  turnToward(u, desired, dt);
  const diff = Math.abs(wrapAngle(desired - u.heading));
  const maxSp = u.def.speed * u.speedMult();
  let f = factor;
  if (arrive) {
    const brake = (u.speed * u.speed) / (2 * Math.max(1, u.def.accel)) + 4;
    f *= clamp(d / brake, 0, 1);
  }
  if (u.isSmall) f = Math.max(f, arrive && d < 20 ? 0.3 : 0.5);
  else f *= clamp(1 - diff / (Math.PI * 0.7), 0.12, 1);
  approachSpeed(u, Math.min(maxSp * f, cap), dt);
}

function turnToward(u: Unit, desired: number, dt: number) {
  if (u.effects.tractored > 0) return;
  let rate = u.def.turnRate;
  if (!u.hardpointAlive('engine')) rate *= 0.5;
  if (u.effects.boost > 0) rate *= 1.3;
  const diff = wrapAngle(desired - u.heading);
  const step = clamp(diff, -rate * dt, rate * dt);
  u.heading = wrapAngle(u.heading + step);
}

function approachSpeed(u: Unit, target: number, dt: number) {
  const a = Math.max(1, u.def.accel) * (u.effects.boost > 0 ? 1.8 : 1);
  if (u.speed < target) u.speed = Math.min(target, u.speed + a * dt);
  else u.speed = Math.max(target, u.speed - a * 1.5 * dt);
}

function brake(u: Unit, dt: number, face?: Vec2) {
  if (face) turnToward(u, Math.atan2(face.y - u.pos.y, face.x - u.pos.x), dt);
  approachSpeed(u, 0, dt);
}

/** Pick an enemy near `anchor` to chase, preferring what our main weapon is good against. */
function pickEngage(u: Unit, anchor: Vec2, radius: number, ignoreSmall = false): Unit | null {
  const pri = u.weapons[0]?.def.targets ?? [];
  let best: Unit | null = null;
  let bestScore = Infinity;
  for (const e of u.nearby) {
    if (e.dead || !e.visible[u.team]) continue;
    if (ignoreSmall && e.isSmall) continue;
    if (dist(anchor, e.pos) > radius + e.def.radius) continue;
    const idx = pri.indexOf(e.cls);
    const score = (idx < 0 ? 10 : idx) * 100000 + dist(u.pos, e.pos);
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

/** Close with and fight a target, using a behavior that suits the hull size. */
function pursue(u: Unit, t: Unit, dt: number) {
  const d = dist(u.pos, t.pos);
  if (u.isSmall) {
    const desiredAlt = t.isSmall ? t.alt : t.alt + 6;
    u.alt += (desiredAlt - u.alt) * Math.min(1, dt * 0.8);
    if (t.isSmall) {
      // dogfight: chase with a little lead
      const lead = Math.min(1, d / 200);
      steerTo(u, t.pos.x + Math.cos(t.heading) * t.speed * lead, t.pos.y + Math.sin(t.heading) * t.speed * lead, dt, 1, false);
      return;
    }
    // strafing runs against big targets
    const close = t.def.radius + (u.cls === 'bomber' ? 30 : 22);
    if (u.strafe === 'approach') {
      steerTo(u, t.pos.x, t.pos.y, dt, 1, false);
      if (d < close) {
        u.strafe = 'break';
        u.breakTimer = 3;
        const side = (u.id % 2 === 0 ? 1 : -1) * (30 + (u.id % 5) * 10);
        const fx = Math.cos(u.heading);
        const fy = Math.sin(u.heading);
        const out = t.def.radius + 110;
        u.breakPoint = { x: t.pos.x + fx * out - fy * side, y: t.pos.y + fy * out + fx * side };
      }
    } else {
      steerTo(u, u.breakPoint.x, u.breakPoint.y, dt, 1, false);
      u.breakTimer -= dt;
      if (u.breakTimer <= 0 || dist(u.pos, u.breakPoint) < 25) u.strafe = 'approach';
    }
    return;
  }
  if (u.cls === 'corvette') {
    const want = standoff(u) * 0.75;
    if (d > want + t.def.radius + 30) {
      steerTo(u, t.pos.x, t.pos.y, dt, 1, false);
    } else {
      // circle the target
      const a = Math.atan2(u.pos.y - t.pos.y, u.pos.x - t.pos.x) + 0.6;
      const r = want + t.def.radius;
      steerTo(u, t.pos.x + Math.cos(a) * r, t.pos.y + Math.sin(a) * r, dt, 0.85, false);
    }
    return;
  }
  const want = standoff(u) + t.def.radius;
  if (d > want) steerTo(u, t.pos.x, t.pos.y, dt, 1, true);
  else brake(u, dt, t.pos);
}

function integrate(world: World, u: Unit, dt: number) {
  u.pos.x += Math.cos(u.heading) * u.speed * dt;
  u.pos.y += Math.sin(u.heading) * u.speed * dt;
  const p = world.clampToMap(u.pos);
  u.pos.x = p.x;
  u.pos.y = p.y;
}

export function updateMovement(world: World, u: Unit, dt: number) {
  terrain = world.map.asteroids;
  rocks = fieldRocks(world.map);
  if (u.def.speed <= 0) {
    if (u.role === 'station') u.heading = wrapAngle(u.heading + u.def.turnRate * dt);
    return;
  }
  const o = u.order;

  if (o.type === 'attack') {
    const t = world.get(o.targetId);
    if (t && t.visible[u.team]) {
      pursue(u, t, dt);
      integrate(world, u, dt);
      return;
    }
    setIdle(u);
  }

  if (o.type === 'move') {
    if (o.attackMove) {
      // frigates and capitals don't halt for fighters: turrets fire at them while the ship keeps moving
      const bigShip = !u.isSmall && u.cls !== 'corvette';
      if (u.engage && (u.engage.dead || !u.engage.visible[u.team] || (bigShip && u.engage.isSmall) || dist(u.engage.pos, u.pos) > (u.def.engageRadius || 300) * 1.5)) {
        u.engage = null;
      }
      if (!u.engage) u.engage = pickEngage(u, u.pos, u.def.engageRadius || maxRange(u), bigShip);
      const t = u.engage;
      if (t) {
        if (u.isSmall || u.cls === 'corvette') {
          pursue(u, t, dt);
          integrate(world, u, dt);
          return;
        }
        if (dist(u.pos, t.pos) - t.def.radius < maxRange(u) * 0.9) {
          brake(u, dt, t.pos);
          integrate(world, u, dt);
          return;
        }
      }
    }
    const arriveR = u.isSmall ? 18 : Math.max(6, u.def.radius * 0.3);
    const pace = fleetPace(world, u, o);
    if (u.isSmall && pace < topSpeed(u) * 0.5) {
      // the fleet is too slow to fly with: circle a marker that travels at the fleet's pace
      const p = (u.pace ??= { ...u.pos });
      const pd = Math.hypot(o.x - p.x, o.y - p.y);
      if (pd < arriveR) {
        setIdle(u);
        u.guard = { x: o.x, y: o.y };
      } else {
        const step = Math.min(pd, pace * dt);
        p.x += ((o.x - p.x) / pd) * step;
        p.y += ((o.y - p.y) / pd) * step;
        u.orbitPhase += dt * (u.cls === 'fighter' ? 0.9 : 0.6);
        steerTo(u, p.x + Math.cos(u.orbitPhase) * 45 + u.slot.x, p.y + Math.sin(u.orbitPhase) * 45 + u.slot.y, dt, 0.6, false);
      }
    } else {
      u.pace = null;
      const d = Math.hypot(o.x - u.pos.x, o.y - u.pos.y);
      if (d < arriveR) {
        setIdle(u);
        u.guard = { x: o.x, y: o.y };
      } else {
        steerTo(u, o.x, o.y, dt, 1, !u.isSmall, pace);
      }
    }
    if (u.isSmall) u.alt += (u.def.altitude - u.alt) * Math.min(1, dt * 0.3);
    integrate(world, u, dt);
    return;
  }

  // Idle: guard an anchor (our carrier, or where we were parked)
  const escort = u.escort && !u.escort.dead ? u.escort : null;
  const anchor = escort ? escort.pos : u.guard;
  if (u.def.engageRadius > 0) {
    const leash = u.def.engageRadius * 1.6;
    if (u.engage && (u.engage.dead || !u.engage.visible[u.team] || dist(anchor, u.engage.pos) > leash)) u.engage = null;
    if (!u.engage) u.engage = pickEngage(u, anchor, u.def.engageRadius);
    if (u.engage) {
      pursue(u, u.engage, dt);
      integrate(world, u, dt);
      return;
    }
  }
  if (u.isSmall) {
    // fly a loose orbit around the anchor
    u.orbitPhase += dt * (u.cls === 'fighter' ? 0.9 : 0.6);
    const r = escort ? escort.def.radius + 35 : 40;
    const ox = Math.cos(u.orbitPhase) * r + u.slot.x;
    const oy = Math.sin(u.orbitPhase) * r + u.slot.y;
    steerTo(u, anchor.x + ox, anchor.y + oy, dt, 0.55, false);
    u.alt += (u.def.altitude - u.alt) * Math.min(1, dt * 0.3);
  } else if (dist(u.pos, anchor) > u.def.radius * 1.5 + 10) {
    steerTo(u, anchor.x, anchor.y, dt, 0.6, true);
  } else {
    brake(u, dt);
  }
  integrate(world, u, dt);
}

/** Soft collisions between hulls so ships don't stack on top of each other. */
export function separate(world: World) {
  const big: Unit[] = [];
  const small: Unit[] = [];
  for (const u of world.units) {
    if (u.dead) continue;
    (u.isSmall ? small : big).push(u);
    // hard boundary: nothing ends up inside an asteroid field, whatever pushed it there
    if (u.def.speed <= 0) continue;
    if (u.threadsAsteroids) {
      // small craft fly inside fields but never through a solid rock
      const fields = fieldRocks(world.map);
      world.map.asteroids.forEach((c, i) => {
        if (Math.hypot(u.pos.x - c.x, u.pos.y - c.y) > c.r + 20) return;
        for (const r of fields[i]) {
          if (!r.r) continue;
          const min = r.r + u.def.radius * 0.6;
          const dx = u.pos.x - r.x, dy = u.pos.y - r.y;
          const d = Math.hypot(dx, dy);
          if (d >= min) continue;
          const nx = d > 0.01 ? dx / d : 1, ny = d > 0.01 ? dy / d : 0;
          u.pos.x = r.x + nx * min;
          u.pos.y = r.y + ny * min;
        }
      });
      continue;
    }
    for (const c of world.map.asteroids) {
      const min = c.r + u.def.radius * 0.5;
      const dx = u.pos.x - c.x, dy = u.pos.y - c.y;
      const d = Math.hypot(dx, dy);
      if (d >= min) continue;
      const nx = d > 0.01 ? dx / d : 1, ny = d > 0.01 ? dy / d : 0;
      u.pos.x = c.x + nx * min;
      u.pos.y = c.y + ny * min;
    }
  }
  for (let i = 0; i < big.length; i++) {
    const a = big[i];
    for (let j = i + 1; j < big.length; j++) {
      const b = big[j];
      const min = (a.def.radius + b.def.radius) * 0.85;
      const dx = b.pos.x - a.pos.x;
      const dy = b.pos.y - a.pos.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const overlap = (min - d) * 0.5;
      const nx = dx / d;
      const ny = dy / d;
      const ma = a.def.speed <= 0 ? Infinity : a.def.radius * a.def.radius;
      const mb = b.def.speed <= 0 ? Infinity : b.def.radius * b.def.radius;
      if (ma === Infinity && mb === Infinity) continue;
      const wa = ma === Infinity ? 0 : mb === Infinity ? 1 : mb / (ma + mb);
      const wb = 1 - wa;
      a.pos.x -= nx * overlap * wa * 2 * 0.5;
      a.pos.y -= ny * overlap * wa * 2 * 0.5;
      b.pos.x += nx * overlap * wb * 2 * 0.5;
      b.pos.y += ny * overlap * wb * 2 * 0.5;
    }
  }
  // fighters keep a little personal space
  for (let i = 0; i < small.length; i++) {
    const a = small[i];
    for (let j = i + 1; j < small.length; j++) {
      const b = small[j];
      const dx = b.pos.x - a.pos.x;
      const dy = b.pos.y - a.pos.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 25 || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = (5 - d) * 0.25;
      a.pos.x -= (dx / d) * push;
      a.pos.y -= (dy / d) * push;
      b.pos.x += (dx / d) * push;
      b.pos.y += (dy / d) * push;
    }
  }
}
