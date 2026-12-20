import { ABILITIES, type AbilityId } from '../sim/defs';
import type { Unit } from '../sim/unit';
import type { World } from '../sim/world';
import type { GameView } from '../render/view';
import type { CameraController } from './camera';
import { on } from './lifecycle';

export interface DragBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface ControlCallbacks {
  onPause(): void;
  onCommand(kind: 'move' | 'attack' | 'ability' | 'select' | 'error'): void;
  onMessage(text: string): void;
  /** Toggle the cinematic camera (V). Called with false when Esc / a click should leave it. */
  onCinematic?(on: boolean): void;
}

/** Key that toggles the cinematic camera. */
export const CINEMATIC_KEY = 'KeyV';

/** Abilities available across a selection, in a stable order (max 3, bound to Z/X/C). */
export function selectionAbilities(units: Iterable<Unit>, team: number): AbilityId[] {
  const out: AbilityId[] = [];
  for (const u of units) {
    if (u.team !== team || u.dead) continue;
    for (const a of u.abilities) if (!out.includes(a.id)) out.push(a.id);
  }
  return out.slice(0, 3);
}

export const ABILITY_KEYS = ['Z', 'X', 'C'];

export class Controls {
  selected = new Set<Unit>();
  hovered: Unit | null = null;
  hoveredHardpoint: { unit: Unit; index: number } | null = null;
  drag: DragBox | null = null;
  dragging = false;
  attackMoveArmed = false;
  abilityTargeting: AbilityId | null = null;
  showAllHardpoints = false;
  private groups = new Map<number, Set<number>>();
  private lastClick = { t: 0, role: '' };
  private lastGroupKey = { t: 0, n: -1 };
  mouseX = 0;
  mouseY = 0;
  enabled = true;
  /** Cinematic camera running: any click / Esc / V leaves it, everything else is ignored. */
  cinematic = false;

  constructor(
    private dom: HTMLElement,
    private world: World,
    private view: GameView,
    private cam: CameraController,
    private cb: ControlCallbacks,
  ) {
    on(dom, 'contextmenu', (e) => e.preventDefault());
    on(dom, 'pointerdown', (e) => this.onDown(e));
    on(window, 'pointermove', (e) => this.onMove(e));
    on(window, 'pointerup', (e) => this.onUp(e));
    on(window, 'keydown', (e) => this.onKey(e));
    on(window, 'keyup', (e) => cam.keys.delete(e.code));
    on(window, 'blur', () => cam.keys.clear());
  }

  get player() {
    return this.world.player;
  }

  ownSelected(): Unit[] {
    return [...this.selected].filter((u) => !u.dead && u.team === this.player);
  }

  private targetedCache = new Set<Unit>();

  /** Enemy units our selection is currently ordered to attack (for red rings). Refreshed in update(). */
  targetedUnits(): Set<Unit> {
    return this.targetedCache;
  }

  private computeTargeted(): Set<Unit> {
    const out = new Set<Unit>();
    for (const u of this.selected) {
      if (u.order.type === 'attack') {
        const t = this.world.get(u.order.targetId);
        if (t) out.add(t);
      }
    }
    return out;
  }

  // ---------- picking ----------

  pick(sx: number, sy: number): Unit | null {
    let best: Unit | null = null;
    let bestScore = Infinity;
    for (const u of this.world.units) {
      if (u.dead || !u.visible[this.player]) continue;
      const p = this.view.project(u.pos.x, u.alt, u.pos.y);
      if (!p.onScreen) continue;
      const r = Math.max(u.isSmall ? 9 : 12, this.view.screenRadius(u.pos.x, u.alt, u.pos.y, u.def.radius * (u.isSmall ? 2 : 0.9)));
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d > r) continue;
      const score = d / r + (u.isStructure ? 0.5 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = u;
      }
    }
    return best;
  }

  /** Units whose hardpoint markers are shown (and can be clicked). */
  hardpointCandidates(): Unit[] {
    const out: Unit[] = [];
    const targeted = this.targetedCache;
    for (const u of this.world.units) {
      if (u.dead || !u.hasHardpoints || !u.visible[this.player]) continue;
      if (this.showAllHardpoints || this.hovered === u || this.selected.has(u) || targeted.has(u)) out.push(u);
    }
    return out;
  }

  pickHardpoint(sx: number, sy: number): { unit: Unit; index: number } | null {
    let best: { unit: Unit; index: number } | null = null;
    let bd = 12;
    for (const u of this.hardpointCandidates()) {
      for (let i = 0; i < u.hardpoints.length; i++) {
        if (!u.hardpoints[i].alive) continue;
        const w = u.hardpointWorld(i);
        const p = this.view.project(w.x, u.alt + 4, w.y);
        const d = Math.hypot(p.x - sx, p.y - sy);
        if (d < bd) {
          bd = d;
          best = { unit: u, index: i };
        }
      }
    }
    return best;
  }

  // ---------- events ----------

  private onDown(e: PointerEvent) {
    if (this.cinematic) {
      e.preventDefault();
      this.cb.onCinematic?.(false);
      return;
    }
    if (!this.enabled) return;
    if (e.button === 0) {
      if (this.abilityTargeting) {
        const t = this.pick(e.clientX, e.clientY);
        const id = this.abilityTargeting;
        this.abilityTargeting = null;
        if (t && t.team !== this.player) {
          const n = this.world.useAbility(this.ownSelected(), id, t);
          if (n) this.cb.onCommand('ability');
          else {
            this.cb.onCommand('error');
            this.cb.onMessage('Target out of range or not a valid target');
          }
        }
        return;
      }
      if (this.attackMoveArmed) {
        this.attackMoveArmed = false;
        this.issueAt(e.clientX, e.clientY, true);
        return;
      }
      this.drag = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY };
      this.dragging = false;
    } else if (e.button === 2) {
      if (this.abilityTargeting || this.attackMoveArmed) {
        this.abilityTargeting = null;
        this.attackMoveArmed = false;
        return;
      }
      this.issueAt(e.clientX, e.clientY, false);
    }
  }

  private onMove(e: PointerEvent) {
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
    if (this.drag) {
      this.drag.x1 = e.clientX;
      this.drag.y1 = e.clientY;
      if (Math.abs(this.drag.x1 - this.drag.x0) + Math.abs(this.drag.y1 - this.drag.y0) > 6) this.dragging = true;
    }
  }

  private onUp(e: PointerEvent) {
    if (e.button !== 0 || !this.drag) return;
    const d = this.drag;
    this.drag = null;
    if (this.dragging) this.boxSelect(d, e.shiftKey);
    else this.clickSelect(e.clientX, e.clientY, e.shiftKey);
    this.dragging = false;
  }

  private group(u: Unit): Unit[] {
    return u.squad ? u.squad.alive() : [u];
  }

  private clickSelect(x: number, y: number, shift: boolean) {
    const u = this.pick(x, y);
    if (!u) {
      if (!shift) this.selected.clear();
      return;
    }
    const now = performance.now();
    const dbl = now - this.lastClick.t < 320 && this.lastClick.role === u.role;
    this.lastClick = { t: now, role: u.role };
    if (u.team !== this.player) {
      this.selected = new Set([u]);
      return;
    }
    if (dbl) {
      // all of this type on screen
      const same = this.world.units.filter((o) => {
        if (o.dead || o.team !== this.player || o.role !== u.role) return false;
        const p = this.view.project(o.pos.x, o.alt, o.pos.y);
        return p.onScreen && p.x >= 0 && p.y >= 0 && p.x <= this.view.width && p.y <= this.view.height;
      });
      this.selected = new Set(same);
      this.cb.onCommand('select');
      return;
    }
    const g = this.group(u);
    if (shift) {
      if (this.selected.has(u)) g.forEach((m) => this.selected.delete(m));
      else {
        for (const s of this.selected) if (s.team !== this.player) this.selected.delete(s);
        g.forEach((m) => this.selected.add(m));
      }
    } else {
      this.selected = new Set(g);
    }
    this.cb.onCommand('select');
  }

  private boxSelect(d: DragBox, shift: boolean) {
    const x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1);
    const y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1);
    const inside: Unit[] = [];
    for (const u of this.world.units) {
      if (u.dead || u.team !== this.player) continue;
      const p = this.view.project(u.pos.x, u.alt, u.pos.y);
      if (p.onScreen && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1) inside.push(u);
    }
    const mobile = inside.filter((u) => !u.isStructure);
    const pick = mobile.length ? mobile : inside;
    if (!shift) this.selected.clear();
    for (const s of this.selected) if (s.team !== this.player) this.selected.delete(s);
    for (const u of pick) this.group(u).forEach((m) => this.selected.add(m));
    if (pick.length) this.cb.onCommand('select');
  }

  private issueAt(x: number, y: number, attackMove: boolean) {
    const own = this.ownSelected();
    if (!own.length) return;
    const hp = this.pickHardpoint(x, y);
    if (hp && hp.unit.team !== this.player) {
      this.world.commandAttack(own, hp.unit, hp.index);
      this.cb.onCommand('attack');
      return;
    }
    const t = this.pick(x, y);
    if (t && t.team !== this.player) {
      this.world.commandAttack(own, t, null);
      this.cb.onCommand('attack');
      return;
    }
    const g = this.view.groundAt(x, y);
    if (!g) return;
    const movers = own.filter((u) => u.def.speed > 0);
    if (!movers.length) {
      if (own.some((u) => u.role === 'station')) {
        this.world.setRally(this.player, g);
        this.view.moveMarker(g.x, g.y, false);
        this.cb.onMessage('Rally point set');
        this.cb.onCommand('move');
      }
      return;
    }
    this.world.commandMove(movers, g.x, g.y, attackMove);
    this.view.moveMarker(g.x, g.y, attackMove);
    this.cb.onCommand('move');
  }

  triggerAbility(index: number) {
    const own = this.ownSelected();
    const ids = selectionAbilities(own, this.player);
    const id = ids[index];
    if (!id) return;
    if (ABILITIES[id].targeted) {
      this.abilityTargeting = id;
      this.attackMoveArmed = false;
      return;
    }
    const n = this.world.useAbility(own, id);
    this.cb.onCommand(n ? 'ability' : 'error');
  }

  centerOnSelection() {
    const own = [...this.selected].filter((u) => !u.dead);
    if (!own.length) return;
    let x = 0, y = 0;
    for (const u of own) { x += u.pos.x; y += u.pos.y; }
    this.cam.focus(x / own.length, y / own.length);
  }

  private onKey(e: KeyboardEvent) {
    if (this.cinematic) {
      if (e.code === CINEMATIC_KEY || e.code === 'Escape' || e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        this.cb.onCinematic?.(false);
      } else if (e.code === 'KeyP') {
        this.cb.onCinematic?.(false);
        this.cb.onPause();
      }
      return;
    }
    if (!this.enabled) {
      if (e.code === 'Escape' || e.code === 'KeyP') this.cb.onPause();
      return;
    }
    const code = e.code;
    if (code === 'Tab') {
      e.preventDefault();
      this.showAllHardpoints = !this.showAllHardpoints;
      return;
    }
    if (code.startsWith('Digit')) {
      const n = Number(code.slice(5));
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        this.groups.set(n, new Set(this.ownSelected().map((u) => u.id)));
        this.cb.onMessage(`Group ${n} assigned`);
        return;
      }
      const ids = this.groups.get(n);
      if (!ids) return;
      const units = [...ids].map((id) => this.world.get(id)).filter((u): u is Unit => !!u);
      if (e.shiftKey) units.forEach((u) => this.selected.add(u));
      else this.selected = new Set(units);
      const now = performance.now();
      if (this.lastGroupKey.n === n && now - this.lastGroupKey.t < 400) this.centerOnSelection();
      this.lastGroupKey = { t: now, n };
      return;
    }
    switch (code) {
      case 'Escape':
        if (this.abilityTargeting || this.attackMoveArmed) {
          this.abilityTargeting = null;
          this.attackMoveArmed = false;
        } else this.cb.onPause();
        return;
      case 'KeyP':
        this.cb.onPause();
        return;
      case 'KeyF':
        if (this.ownSelected().some((u) => u.def.speed > 0)) {
          this.attackMoveArmed = true;
          this.abilityTargeting = null;
        }
        return;
      case 'KeyH':
        this.world.commandStop(this.ownSelected());
        return;
      case CINEMATIC_KEY:
      case 'Space':
        e.preventDefault();
        if (!e.repeat) {
          this.drag = null;
          this.dragging = false;
          this.abilityTargeting = null;
          this.attackMoveArmed = false;
          this.cb.onCinematic?.(true);
        }
        return;
      case 'KeyZ':
        this.triggerAbility(0);
        return;
      case 'KeyX':
        this.triggerAbility(1);
        return;
      case 'KeyC':
        this.triggerAbility(2);
        return;
      case 'KeyG':
        this.centerOnSelection();
        return;
      case 'Home':
      case 'Backspace': {
        const st = this.world.teams[this.player].station;
        if (st) this.cam.focus(st.pos.x, st.pos.y);
        return;
      }
    }
    this.cam.keys.add(code);
  }

  /** Per-frame: drop dead units and refresh hover under the (possibly static) cursor. */
  update() {
    for (const u of this.selected) if (u.dead) this.selected.delete(u);
    this.targetedCache = this.computeTargeted();
    this.hoveredHardpoint = this.pickHardpoint(this.mouseX, this.mouseY);
    this.hovered = this.hoveredHardpoint?.unit ?? this.pick(this.mouseX, this.mouseY);
    this.dom.style.cursor = this.abilityTargeting || this.attackMoveArmed ? 'crosshair' : this.hovered && this.hovered.team !== this.player && this.ownSelected().length ? 'pointer' : 'default';
  }
}
