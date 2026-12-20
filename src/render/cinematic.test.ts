import { describe, expect, it } from 'bun:test';
import * as THREE from 'three';
import { World } from '../sim/world';
import { AICommander } from '../sim/ai';
import { MAP_ORRIN_GAP } from '../sim/map';
import { CinematicDirector } from './cinematic';

function insideHull(w: World, p: THREE.Vector3): boolean {
  for (const u of w.units) {
    if (u.dead || u.isSmall) continue;
    const dx = p.x - u.pos.x, dy = p.y - u.alt, dz = p.z - u.pos.y;
    const c = Math.cos(u.heading), s = Math.sin(u.heading);
    const lf = dx * c + dz * s, ll = -dx * s + dz * c;
    // the visible hull: half length along the keel, a thin slab vertically
    if (Math.abs(lf) < u.def.length * 0.45 && Math.abs(ll) < u.def.radius * 0.4 && Math.abs(dy) < u.def.radius * 0.2) return true;
  }
  return false;
}

describe('cinematic director', () => {
  it('films an AI-vs-AI battle forever without NaNs or hull clipping, and survives an empty world', () => {
    const w = new World(MAP_ORRIN_GAP, ['covenant', 'khar'], 'normal', 7);
    const ais = [new AICommander(w, 0, 'hard'), new AICommander(w, 1, 'hard')];
    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 2, 30000);
    cam.position.set(0, 900, 600);
    cam.lookAt(0, 0, 0);
    const dir = new CinematicDirector(cam, w, { menu: true });
    dir.start();
    const kinds = new Set<string>();
    let clipped = 0;
    for (let i = 0; i < 6000; i++) {
      if (i % 200 === 0) w.teams.forEach((t) => (t.credits += 3000));
      ais.forEach((a) => a.update(0.05));
      w.update(0.05);
      const ev = w.events;
      w.events = [];
      dir.onEvents(ev);
      dir.update(0.05);
      kinds.add(dir.shotKind);
      expect(Number.isFinite(cam.position.x + cam.position.y + cam.position.z + cam.fov)).toBe(true);
      if (i > 60 && insideHull(w, cam.position)) clipped++;
    }
    expect(clipped).toBe(0);
    expect(kinds.size).toBeGreaterThanOrEqual(5);

    // wipe the battlefield: the director must keep going on an empty world
    for (const u of w.units) u.dead = true;
    w.units = [];
    for (let i = 0; i < 400; i++) dir.update(0.05);
    expect(Number.isFinite(cam.position.x + cam.position.y + cam.position.z)).toBe(true);
    expect(dir.shotKind).toBe('establishing');

    dir.stop();
    expect(cam.fov).toBe(45);
  });
});
