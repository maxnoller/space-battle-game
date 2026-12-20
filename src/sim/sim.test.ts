import { describe, expect, it } from 'bun:test';
import { World } from './world';
import { AICommander } from './ai';
import { MAP_ORRIN_GAP } from './map';
import { fieldRocks } from './rocks';
import { applyDamage } from './combat';
import { getDef } from './defs';

describe('damage pipeline', () => {
  it('shields absorb lasers but torpedoes go straight to hardpoints', () => {
    const w = new World(MAP_ORRIN_GAP, ['covenant', 'khar']);
    const frig = w.units.find((u) => u.team === 1 && u.role === 'frigate')!;
    const laser = getDef('covenant', 'corvette').weapons[0];
    const torp = getDef('covenant', 'bomber').weapons[0];
    const s0 = frig.shields;
    applyDamage(w, frig, 50, laser, null, 0);
    expect(frig.shields).toBeCloseTo(s0 - 50);
    expect(frig.hull).toBe(frig.maxHull);
    applyDamage(w, frig, 100, torp, 3, 0); // shield generator
    expect(frig.shields).toBeCloseTo(s0 - 50);
    expect(frig.hardpoints[3].hp).toBe(frig.hardpoints[3].maxHp - 100);
    expect(frig.hull).toBeCloseTo(frig.maxHull - 60);
  });

  it('destroying the shield generator collapses shields', () => {
    const w = new World(MAP_ORRIN_GAP, ['covenant', 'khar']);
    const frig = w.units.find((u) => u.team === 1 && u.role === 'frigate')!;
    const torp = getDef('covenant', 'bomber').weapons[0];
    applyDamage(w, frig, frig.hardpoints[3].maxHp + 1, torp, 3, 0);
    expect(frig.hardpoints[3].alive).toBe(false);
    expect(frig.shields).toBe(0);
    w.update(1);
    expect(frig.shields).toBe(0);
  });

  it('ion weapons strip shields fast but barely scratch hull', () => {
    const w = new World(MAP_ORRIN_GAP, ['covenant', 'khar']);
    const frig = w.units.find((u) => u.team === 1 && u.role === 'frigate')!;
    const ion = getDef('covenant', 'battleship').hardpoints[4].weapons![0];
    frig.shields = 100;
    applyDamage(w, frig, 100, ion, null, 0);
    expect(frig.shields).toBe(0);
    // 300 shield-equivalent: 100 soaked, remaining 200/3 ≈ 66.7 raw * 0.15 to hull/hardpoint
    expect(frig.maxHull - frig.hull).toBeCloseTo(66.67 * 0.15 * 0.6, 1);
  });
});

describe('terrain', () => {
  it('big hulls route around asteroid fields; small craft weave through without hitting rocks', () => {
    const w = new World(MAP_ORRIN_GAP, ['covenant', 'khar']);
    for (const u of [...w.units]) w.kill(u, null); // empty arena
    w.winner = null;
    const field = MAP_ORRIN_GAP.asteroids[0]; // centre field at (0, 0)
    const solid = fieldRocks(MAP_ORRIN_GAP)[0].filter((r) => r.r > 0);
    const roles = ['interceptor', 'bomber', 'corvette', 'frigate', 'cruiser', 'battleship'] as const;
    const ships = roles.map((r, i) => {
      const g = w.spawnGroup(r, 0, { x: -420, y: -40 + i * 16 }, 0);
      w.commandMove(g, 420, -40 + i * 16);
      return g;
    });
    const big = ships.flat().filter((u) => !u.threadsAsteroids);
    const small = ships.flat().filter((u) => u.threadsAsteroids);
    expect(small.map((u) => u.role)).toEqual(expect.arrayContaining(['interceptor', 'bomber', 'corvette']));
    let bigDeepest = Infinity;
    let smallDeepest = Infinity;
    let rockGap = Infinity;
    for (let t = 0; t < 30 * 240; t++) {
      w.update(1 / 30);
      for (const u of big) bigDeepest = Math.min(bigDeepest, Math.hypot(u.pos.x - field.x, u.pos.y - field.y) - field.r);
      for (const u of small) {
        smallDeepest = Math.min(smallDeepest, Math.hypot(u.pos.x - field.x, u.pos.y - field.y) - field.r);
        for (const r of solid) rockGap = Math.min(rockGap, Math.hypot(u.pos.x - r.x, u.pos.y - r.y) - r.r);
      }
    }
    expect(bigDeepest).toBeGreaterThan(0); // big ships never enter the field
    expect(smallDeepest).toBeLessThan(-100); // small craft fly through the middle of it
    expect(rockGap).toBeGreaterThanOrEqual(0); // ...without passing through a rock
    for (const u of ships.flat()) expect(u.pos.x).toBeGreaterThan(300); // and everyone got across
  });
});

describe('full match', () => {
  for (const diff of ['easy', 'hard'] as const) {
    it(`AI vs AI (${diff}) runs without errors and makes progress`, () => {
      const w = new World(MAP_ORRIN_GAP, ['covenant', 'khar'], diff, 42);
      const a = new AICommander(w, 0, 'normal');
      const b = new AICommander(w, 1, diff);
      const dt = 1 / 30;
      let t = 0;
      let maxUnits = 0;
      let peakProjectiles = 0;
      while (t < 25 * 60 && w.winner === null) {
        a.update(dt);
        b.update(dt);
        w.update(dt);
        w.events.length = 0;
        t += dt;
        maxUnits = Math.max(maxUnits, w.units.length);
        peakProjectiles = Math.max(peakProjectiles, w.projectiles.length);
        for (const u of w.units) {
          if (!Number.isFinite(u.pos.x) || !Number.isFinite(u.pos.y)) throw new Error('NaN position ' + u.def.name);
        }
      }
      const s = w.teams.map((x) => x.stats);
      console.log(diff, { minutes: (t / 60).toFixed(1), winner: w.winner, maxUnits, peakProjectiles, stats: s,
        levels: w.teams.map((x) => x.station?.level), mines: w.nodes.map((n) => n.owner) });
      expect(s[0].built + s[1].built).toBeGreaterThan(5);
      expect(s[0].lost + s[1].lost).toBeGreaterThan(3);
    }, 60_000);
  }
});

describe('hangar fighters', () => {
  it('orbit their carrier until ordered, then hold where the order leaves them', () => {
    const w = new World(MAP_ORRIN_GAP, ['covenant', 'khar'], 'normal', 7);
    const st = w.teams[0].station!;
    const squad = w.spawnGroup('interceptor', 0, { ...st.pos }, st.heading, true);
    for (const m of squad) {
      m.escort = st;
      m.guard = { ...st.pos };
    }
    const far = (ms: typeof squad) => Math.max(...ms.map((m) => Math.hypot(m.pos.x - st.pos.x, m.pos.y - st.pos.y)));
    for (let i = 0; i < 300; i++) w.update(1 / 30);
    expect(far(squad)).toBeLessThan(st.def.radius + 120); // unordered: they guard the station

    const dest = { x: st.pos.x + (st.pos.x < 0 ? 700 : -700), y: st.pos.y + 150 };
    w.commandMove(squad, dest.x, dest.y);
    for (let i = 0; i < 30 * 30; i++) w.update(1 / 30);
    for (const m of squad) {
      expect(m.order.type).toBe('idle');
      expect(Math.hypot(m.pos.x - dest.x, m.pos.y - dest.y)).toBeLessThan(120); // not flying home
    }
  });
});

describe('fleet moves', () => {
  it('a mixed fleet arrives together instead of the fast ships racing ahead', () => {
    const w = new World(MAP_ORRIN_GAP, ['covenant', 'khar'], 'normal', 11);
    // open water south of the centre field, away from both stations
    const roles = ['interceptor', 'corvette', 'frigate', 'cruiser'] as const;
    const fleet = roles.flatMap((r, i) => w.spawnGroup(r, 0, { x: -500, y: -520 + i * 40 }, 0));
    w.commandMove(fleet, 300, -480);
    const arrived = new Map<number, number>();
    const spread: number[] = [];
    for (let i = 0; i < 30 * 90 && arrived.size < fleet.length; i++) {
      w.update(1 / 30);
      for (const u of fleet) if (u.order.type === 'idle' && !arrived.has(u.id)) arrived.set(u.id, w.time);
      if (i % 30 === 0) {
        const big = fleet.filter((u) => !u.isSmall);
        const xs = big.map((u) => u.pos.x);
        spread.push(Math.max(...xs) - Math.min(...xs));
      }
    }
    expect(arrived.size).toBe(fleet.length);
    const times = [...arrived.values()];
    // corvettes are 2.75x faster than the cruiser, but nobody lands more than a few seconds early
    expect(Math.max(...times) - Math.min(...times)).toBeLessThan(8);
    // and the big hulls stay in one group on the way
    expect(Math.max(...spread)).toBeLessThan(140);
  });
});

describe('production', () => {
  it('an upgraded station builds one more ship at a time per level', () => {
    const w = new World(MAP_ORRIN_GAP, ['covenant', 'khar'], 'normal', 3);
    const ts = w.teams[0];
    const built = (lvl: number) => {
      ts.station!.level = lvl;
      ts.queue = [];
      ts.credits = 1e6;
      for (let i = 0; i < 4; i++) w.queueUnit(0, 'interceptor');
      const t = ts.queue[0].total;
      for (let i = 0; i < Math.ceil((t + 0.5) * 30); i++) w.update(1 / 30);
      return 4 - ts.queue.length;
    };
    expect(built(1)).toBe(1);
    expect(built(2)).toBe(2);
    expect(built(3)).toBe(3);
  });
});
