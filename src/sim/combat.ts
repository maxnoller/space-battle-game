import { maxWeaponRange, type Team, type WeaponDef } from './defs';
import { dist, dist2, wrapAngle, type Vec2 } from './math';
import type { Unit, WeaponState } from './unit';
import type { Projectile, World } from './world';

const rangeCache = new WeakMap<object, number>();
function maxRange(u: Unit): number {
  let r = rangeCache.get(u.def);
  if (r === undefined) {
    r = maxWeaponRange(u.def);
    rangeCache.set(u.def, r);
  }
  return r;
}

/** Periodically rebuild the list of visible enemies around a unit. */
export function scan(world: World, u: Unit, dt: number) {
  u.scanTimer -= dt;
  if (u.scanTimer > 0) return;
  u.scanTimer = 0.35 + world.rng.next() * 0.2;
  const r = Math.max(maxRange(u), u.def.engageRadius, u.def.sensor * 0.8) + 60;
  const out: Unit[] = [];
  for (const e of world.units) {
    if (e.dead || e.team === u.team || !e.visible[u.team]) continue;
    const rr = r + e.def.radius;
    if (dist2(e.pos, u.pos) < rr * rr) out.push(e);
  }
  u.nearby = out;
}

/** Whether a weapon could shoot at this target from where it is right now. */
export function canEngage(u: Unit, w: WeaponState, t: Unit, origin: Vec2): boolean {
  if (t.dead || !t.visible[u.team]) return false;
  if (!w.def.targets.includes(t.cls)) return false;
  const d = dist(origin, t.pos) - t.def.radius;
  if (d > w.def.range) return false;
  if (w.def.arc !== undefined) {
    const ang = Math.atan2(t.pos.y - u.pos.y, t.pos.x - u.pos.x);
    if (Math.abs(wrapAngle(ang - u.heading)) > w.def.arc) return false;
  }
  return true;
}

/** The unit this unit currently wants to fight (explicit order first, then chase target). */
export function focusTarget(world: World, u: Unit): { unit: Unit; hardpoint: number | null } | null {
  if (u.order.type === 'attack') {
    const t = world.get(u.order.targetId);
    if (t) return { unit: t, hardpoint: u.order.hardpoint };
  }
  if (u.engage && !u.engage.dead) return { unit: u.engage, hardpoint: null };
  return null;
}

function chooseTarget(world: World, u: Unit, w: WeaponState, origin: Vec2): { unit: Unit; hardpoint: number | null } | null {
  const focus = focusTarget(world, u);
  if (focus && canEngage(u, w, focus.unit, origin)) return focus;
  let best: Unit | null = null;
  let bestScore = Infinity;
  const pri = w.def.targets;
  for (const e of u.nearby) {
    if (!canEngage(u, w, e, origin)) continue;
    const score = pri.indexOf(e.cls) * 100000 + dist2(origin, e.pos) * 0.01;
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best ? { unit: best, hardpoint: null } : null;
}

export function updateWeapons(world: World, u: Unit, dt: number) {
  if (!u.weapons.length) return;
  const barrage = u.effects.barrage > 0;
  for (const w of u.weapons) {
    if (w.hardpoint >= 0 && !u.hardpoints[w.hardpoint].alive) continue;
    w.cd -= dt * (barrage && w.def.kind === 'torpedo' ? 3 : 1);
    if (w.cd > 0) continue;
    const origin = u.weaponWorld(w);
    const pick = chooseTarget(world, u, w, origin);
    if (!pick) {
      w.cd = 0.15 + world.rng.next() * 0.15;
      continue;
    }
    fire(world, u, w, pick.unit, pick.hardpoint, origin);
    w.cd = w.def.cooldown * (0.9 + world.rng.next() * 0.2);
  }
}

/** Pick which hardpoint a shot lands on: the requested one if alive, otherwise a random live one. */
export function pickHardpoint(world: World, t: Unit, requested: number | null): number {
  if (!t.hasHardpoints) return -1;
  if (requested !== null && t.hardpoints[requested]?.alive) return requested;
  const alive: number[] = [];
  t.hardpoints.forEach((h, i) => h.alive && alive.push(i));
  if (!alive.length) return -1;
  return alive[Math.floor(world.rng.next() * alive.length)];
}

function fire(world: World, u: Unit, w: WeaponState, t: Unit, requested: number | null, origin: Vec2) {
  const def = w.def;
  const hitChance = def.accuracy * (1 - t.evasion() * (1 - def.tracking));
  const hit = world.rng.next() < hitChance;
  const hpIdx = pickHardpoint(world, t, requested);
  let aim: Vec2;
  if (hpIdx >= 0) aim = t.hardpointWorld(hpIdx);
  else {
    const r = t.def.radius * 0.4;
    aim = { x: t.pos.x + world.rng.range(-r, r), y: t.pos.y + world.rng.range(-r, r) };
  }
  if (!hit) {
    // overshoot past the target
    const dx = aim.x - origin.x;
    const dy = aim.y - origin.y;
    const d = Math.hypot(dx, dy) || 1;
    const side = world.rng.range(-1, 1) * (t.def.radius + 12);
    aim = {
      x: aim.x + (dx / d) * 40 + (-dy / d) * side,
      y: aim.y + (dy / d) * 40 + (dx / d) * side,
    };
  }
  const dx = aim.x - origin.x;
  const dy = aim.y - origin.y;
  const total = Math.hypot(dx, dy) || 1;
  const p: Projectile = {
    id: world.allocId(),
    kind: def.kind,
    def,
    team: u.team,
    faction: u.faction,
    x: origin.x,
    y: origin.y,
    alt: u.alt + (u.isSmall ? 0 : 3),
    alt0: u.alt + (u.isSmall ? 0 : 3),
    alt1: t.alt + (t.isSmall ? 0 : 2),
    tx: aim.x,
    ty: aim.y,
    dirX: dx / total,
    dirY: dy / total,
    traveled: 0,
    total,
    targetId: t.id,
    hardpoint: hpIdx,
    damage: def.damage * u.damageMult(),
    hit,
    dead: false,
  };
  world.projectiles.push(p);
  world.events.push({ type: 'fire', kind: def.kind, x: origin.x, y: origin.y, team: u.team });
}

export function updateProjectiles(world: World, dt: number) {
  for (const p of world.projectiles) {
    if (p.dead) continue;
    if (p.def.homing && p.hit) {
      const t = world.get(p.targetId);
      if (t) {
        const aim = p.hardpoint >= 0 && t.hardpoints[p.hardpoint] ? t.hardpointWorld(p.hardpoint) : t.pos;
        p.tx = aim.x;
        p.ty = aim.y;
      }
    }
    const dx = p.tx - p.x;
    const dy = p.ty - p.y;
    const d = Math.hypot(dx, dy);
    const step = p.def.speed * dt;
    if (d <= step) {
      p.x = p.tx;
      p.y = p.ty;
      p.dead = true;
      if (p.hit) impact(world, p);
      continue;
    }
    // homing missiles turn gradually so they arc visibly
    const nx = dx / d;
    const ny = dy / d;
    if (p.def.homing) {
      const k = Math.min(1, dt * 5);
      p.dirX += (nx - p.dirX) * k;
      p.dirY += (ny - p.dirY) * k;
      const l = Math.hypot(p.dirX, p.dirY) || 1;
      p.dirX /= l;
      p.dirY /= l;
    } else {
      p.dirX = nx;
      p.dirY = ny;
    }
    p.x += p.dirX * step;
    p.y += p.dirY * step;
    p.traveled += step;
    const f = Math.min(1, p.traveled / Math.max(1, p.total));
    p.alt = p.alt0 + (p.alt1 - p.alt0) * f;
    if (p.traveled > p.total * 3 + 200) p.dead = true;
  }
}

function impact(world: World, p: Projectile) {
  const t = world.get(p.targetId);
  if (p.def.splash) {
    const r2 = p.def.splash * p.def.splash;
    for (const e of world.units) {
      if (e.dead || e.team === p.team) continue;
      if (dist2(e.pos, { x: p.x, y: p.y }) > r2 + e.def.radius * e.def.radius) continue;
      applyDamage(world, e, p.damage, p.def, e === t ? p.hardpoint : null, p.team);
    }
    world.events.push({ type: 'hit', kind: p.kind, x: p.x, y: p.y, alt: p.alt, shield: false, unitId: t?.id ?? -1, team: p.team });
    return;
  }
  if (!t) return;
  const shield = applyDamage(world, t, p.damage, p.def, p.hardpoint >= 0 ? p.hardpoint : null, p.team);
  world.events.push({ type: 'hit', kind: p.kind, x: p.x, y: p.y, alt: p.alt, shield, unitId: t.id, team: p.team });
}

/**
 * Resolve damage: shields soak energy weapons first (ion triples shield damage,
 * torpedoes skip them), then the remainder hits a hardpoint (60% bleeds into hull)
 * or the hull directly. Returns true if shields absorbed any of it.
 */
export function applyDamage(world: World, t: Unit, amount: number, w: WeaponDef, hardpoint: number | null, attacker: Team | null): boolean {
  if (t.dead) return false;
  let d = amount;
  if (w.kind === 'heavyLaser' && t.isSmall) d *= 0.5;
  if (w.kind === 'flak' && !t.isSmall) d *= 0.25;
  if (w.kind === 'torpedo' && t.isStructure) d *= 0.8;
  t.lastDamaged = world.time;

  const pierce = w.shieldPierce ?? 0;
  let energy = d * (1 - pierce);
  const pierced = d * pierce;
  let shieldHit = false;
  if (t.shields > 0 && energy > 0) {
    const sm = w.shieldMult ?? 1;
    const absorb = energy * sm;
    shieldHit = true;
    if (absorb <= t.shields) {
      t.shields -= absorb;
      energy = 0;
    } else {
      energy = (absorb - t.shields) / sm;
      t.shields = 0;
    }
  }
  const hullDmg = (energy + pierced) * (w.hullMult ?? 1);
  if (hullDmg > 0) damageHull(world, t, hullDmg, hardpoint, attacker);
  if (t.team === world.player && t.role === 'station') {
    world.message('Our station is under attack!', 'bad', 'station-attack', 20);
  }
  return shieldHit;
}

export function damageHull(world: World, t: Unit, dmg: number, hardpoint: number | null, attacker: Team | null) {
  const idx = pickHardpoint(world, t, hardpoint);
  if (idx >= 0) {
    const h = t.hardpoints[idx];
    h.hp -= dmg;
    t.hull -= dmg * 0.6;
    if (h.hp <= 0) destroyHardpoint(world, t, idx);
  } else {
    t.hull -= dmg;
  }
  if (t.hull <= 0) world.kill(t, attacker);
}

export function destroyHardpoint(world: World, t: Unit, idx: number) {
  const h = t.hardpoints[idx];
  if (!h.alive) return;
  h.alive = false;
  h.hp = 0;
  const p = t.hardpointWorld(idx);
  world.events.push({ type: 'hardpointLost', unitId: t.id, index: idx, x: p.x, y: p.y, alt: t.alt });
  if (h.def.kind === 'shield' && !t.hardpointAlive('shield')) t.shields = 0;
  const label = h.def.kind === 'shield' ? 'shield generator' : h.def.kind === 'engine' ? 'engines' : h.def.kind === 'hangar' ? 'hangar' : 'weapon battery';
  if (t.team === world.player) {
    world.message(`${t.def.name}: ${label} destroyed`, 'bad', `hp-${t.id}-${idx}`);
  } else if (h.def.kind !== 'weapon') {
    world.message(`Enemy ${t.def.name}: ${label} destroyed`, 'good', `hp-${t.id}-${idx}`);
  }
}
