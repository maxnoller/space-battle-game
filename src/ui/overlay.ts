import { ABILITIES, ECONOMY } from '../sim/defs';
import { dist2 } from '../sim/math';
import type { Unit } from '../sim/unit';
import type { World } from '../sim/world';
import type { Controls } from '../input/controls';
import type { GameView } from '../render/view';
import { TEAM_COLORS } from '../render/palette';

const HP_ICON: Record<string, string> = { weapon: 'W', shield: 'S', engine: 'E', hangar: 'H' };

function hullColor(f: number): string {
  if (f > 0.6) return '#4ade80';
  if (f > 0.3) return '#facc15';
  return '#ef4444';
}

/** Screen-space 2D layer drawn over the 3D view. */
export class Overlay {
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio, 2);
    this.canvas.width = window.innerWidth * this.dpr;
    this.canvas.height = window.innerHeight * this.dpr;
    this.canvas.style.width = window.innerWidth + 'px';
    this.canvas.style.height = window.innerHeight + 'px';
  }

  draw(world: World, view: GameView, ctl: Controls) {
    const g = this.ctx;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, view.width, view.height);
    const P = world.player;

    this.drawNodes(world, view);
    this.drawOrders(world, view, ctl);

    // health bars
    for (const u of world.units) {
      if (u.dead || !u.visible[P]) continue;
      const sel = ctl.selected.has(u);
      const hov = ctl.hovered === u;
      if (u.isSmall && !sel && !hov) continue;
      const damaged = u.hull < u.maxHull || u.shields < u.maxShields;
      if (u.isStructure && u.role === 'mine' && !damaged && !sel && !hov) continue;
      this.drawBars(u, view, sel || hov);
    }

    // hardpoint markers
    for (const u of ctl.hardpointCandidates()) this.drawHardpoints(u, view, ctl);

    // drag box
    if (ctl.drag && ctl.dragging) {
      const d = ctl.drag;
      g.strokeStyle = 'rgba(120,255,160,0.9)';
      g.fillStyle = 'rgba(120,255,160,0.08)';
      g.lineWidth = 1;
      const x = Math.min(d.x0, d.x1), y = Math.min(d.y0, d.y1);
      g.fillRect(x, y, Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0));
      g.strokeRect(x + 0.5, y + 0.5, Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0));
    }

    // cursor hints
    let hint = '';
    if (ctl.abilityTargeting) hint = `${ABILITIES[ctl.abilityTargeting].name}: click an enemy target`;
    else if (ctl.attackMoveArmed) hint = 'Attack-move: click a destination';
    else if (ctl.hoveredHardpoint) {
      const h = ctl.hoveredHardpoint.unit.hardpoints[ctl.hoveredHardpoint.index];
      hint = `${h.def.name}  ${Math.ceil(h.hp)}/${h.maxHp}`;
      if (ctl.hoveredHardpoint.unit.team !== P && ctl.ownSelected().length) hint += '  (right-click to target)';
    } else if (ctl.hovered) {
      const u = ctl.hovered;
      hint = (u.team === P ? '' : 'Enemy ') + u.def.name;
    } else {
      const gp = view.groundAt(ctl.mouseX, ctl.mouseY);
      if (gp) {
        if (world.map.nebulae.some((n) => dist2(n, gp) < n.r * n.r)) hint = 'Ion nebula: shields fail inside';
        else if (world.map.asteroids.some((n) => dist2(n, gp) < n.r * n.r)) hint = 'Asteroid field: fighters, bombers and corvettes weave through; bigger ships route around';
        else {
          const node = world.nodes.find((n) => dist2(n.pos, gp) < ECONOMY.captureRadius * ECONOMY.captureRadius);
          if (node) hint = node.owner === null ? 'Mining node: park a ship here to build a platform' : node.owner === P ? 'Our mining platform' : 'Enemy mining platform';
        }
      }
    }
    if (hint) {
      g.font = '600 12px "Segoe UI", system-ui, sans-serif';
      const w = g.measureText(hint).width + 14;
      const x = Math.min(view.width - w - 4, ctl.mouseX + 16);
      const y = ctl.mouseY + 22;
      g.fillStyle = 'rgba(6,12,22,0.85)';
      g.strokeStyle = 'rgba(120,170,220,0.4)';
      g.beginPath();
      g.roundRect(x, y, w, 22, 4);
      g.fill();
      g.stroke();
      g.fillStyle = '#d8e6f5';
      g.fillText(hint, x + 7, y + 15);
    }
  }

  private drawBars(u: Unit, view: GameView, emph: boolean) {
    const g = this.ctx;
    const p = view.project(u.pos.x, u.alt, u.pos.y);
    if (!p.onScreen) return;
    const r = view.screenRadius(u.pos.x, u.alt, u.pos.y, u.def.radius);
    const w = u.isSmall ? 16 : Math.max(26, Math.min(110, r * 1.6));
    const x = p.x - w / 2;
    let y = p.y - Math.max(r * 0.8, 10) - 10;
    const a = emph ? 1 : 0.8;
    g.globalAlpha = a;
    if (u.maxShields > 0) {
      g.fillStyle = 'rgba(0,0,0,0.6)';
      g.fillRect(x - 1, y - 1, w + 2, 4);
      g.fillStyle = u.inNebula || u.effects.ionized > 0 ? '#7c6aa8' : '#5cc8ff';
      g.fillRect(x, y, w * (u.shields / u.maxShields), 2);
      y += 4;
    }
    const f = u.hull / u.maxHull;
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(x - 1, y - 1, w + 2, 5);
    g.fillStyle = hullColor(f);
    g.fillRect(x, y, w * f, 3);
    // team tick
    g.fillStyle = TEAM_COLORS[u.team];
    g.fillRect(x - 4, y - (u.maxShields > 0 ? 4 : 0) - 1, 2, u.maxShields > 0 ? 9 : 5);
    g.globalAlpha = 1;
  }

  private drawHardpoints(u: Unit, view: GameView, ctl: Controls) {
    const g = this.ctx;
    const enemy = u.team !== ctl.player;
    g.font = 'bold 9px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < u.hardpoints.length; i++) {
      const h = u.hardpoints[i];
      const w = u.hardpointWorld(i);
      const p = view.project(w.x, u.alt + 4, w.y);
      if (!p.onScreen) continue;
      const hov = ctl.hoveredHardpoint?.unit === u && ctl.hoveredHardpoint.index === i;
      const targeted = [...ctl.selected].some((s) => s.order.type === 'attack' && s.order.targetId === u.id && s.order.hardpoint === i);
      const R = hov ? 9 : 7;
      g.beginPath();
      g.arc(p.x, p.y, R, 0, Math.PI * 2);
      if (!h.alive) {
        g.fillStyle = 'rgba(40,40,40,0.7)';
        g.fill();
        g.strokeStyle = 'rgba(120,120,120,0.7)';
        g.lineWidth = 1;
        g.stroke();
        g.strokeStyle = '#888';
        g.beginPath();
        g.moveTo(p.x - 3, p.y - 3);
        g.lineTo(p.x + 3, p.y + 3);
        g.moveTo(p.x + 3, p.y - 3);
        g.lineTo(p.x - 3, p.y + 3);
        g.stroke();
        continue;
      }
      const f = h.hp / h.maxHp;
      g.fillStyle = enemy ? 'rgba(60,8,8,0.8)' : 'rgba(6,30,16,0.8)';
      g.fill();
      // health arc
      g.beginPath();
      g.arc(p.x, p.y, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f);
      g.strokeStyle = hullColor(f);
      g.lineWidth = 2;
      g.stroke();
      if (hov || targeted) {
        g.beginPath();
        g.arc(p.x, p.y, R + 3, 0, Math.PI * 2);
        g.strokeStyle = targeted ? '#ff5a5a' : '#ffffff';
        g.lineWidth = 1.5;
        g.stroke();
      }
      g.fillStyle = '#fff';
      g.fillText(HP_ICON[h.def.kind], p.x, p.y + 0.5);
    }
    g.textAlign = 'start';
    g.textBaseline = 'alphabetic';
  }

  private drawNodes(world: World, view: GameView) {
    const g = this.ctx;
    for (const n of world.nodes) {
      const p = view.project(n.pos.x, 0, n.pos.y);
      if (!p.onScreen) continue;
      const r = view.screenRadius(n.pos.x, 0, n.pos.y, ECONOMY.captureRadius);
      g.beginPath();
      g.ellipse(p.x, p.y, r, r * 0.55, 0, 0, Math.PI * 2);
      g.strokeStyle = n.owner === null ? 'rgba(250,204,21,0.35)' : n.owner === world.player ? 'rgba(74,222,128,0.35)' : 'rgba(240,82,82,0.35)';
      g.setLineDash([6, 6]);
      g.lineWidth = 1.5;
      g.stroke();
      g.setLineDash([]);
      if (n.owner === null && n.capture > 0 && n.captureTeam !== null) {
        g.beginPath();
        g.ellipse(p.x, p.y, r, r * 0.55, 0, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * n.capture) / ECONOMY.captureTime);
        g.strokeStyle = TEAM_COLORS[n.captureTeam];
        g.lineWidth = 3;
        g.stroke();
      }
      if (n.contested) {
        g.font = 'bold 11px system-ui';
        g.fillStyle = '#facc15';
        g.textAlign = 'center';
        g.fillText('CONTESTED', p.x, p.y - r * 0.55 - 6);
        g.textAlign = 'start';
      }
    }
  }

  private drawOrders(world: World, view: GameView, ctl: Controls) {
    const g = this.ctx;
    const own = ctl.ownSelected();
    if (!own.length) {
      return;
    }
    g.lineWidth = 1;
    for (const u of own) {
      if (u.isSmall && u.squad && u.squad.members.find((m) => !m.dead) !== u) continue; // one line per squad
      const a = view.project(u.pos.x, u.alt, u.pos.y);
      let b = null as null | { x: number; y: number; depth: number };
      if (u.order.type === 'move') {
        b = view.project(u.order.x, 0, u.order.y);
        g.strokeStyle = u.order.attackMove ? 'rgba(255,140,80,0.5)' : 'rgba(120,255,160,0.45)';
      } else if (u.order.type === 'attack') {
        const t = world.get(u.order.targetId);
        if (t) {
          const tp = u.order.hardpoint !== null && t.hardpoints[u.order.hardpoint] ? t.hardpointWorld(u.order.hardpoint) : t.pos;
          b = view.project(tp.x, t.alt, tp.y);
          g.strokeStyle = 'rgba(255,90,90,0.5)';
        }
      }
      // a point behind the camera projects mirrored and would streak across the screen
      if (!b || a.depth > 1 || b.depth > 1) continue;
      g.setLineDash([4, 5]);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
      g.setLineDash([]);
    }
    // rally point when the station is selected
    const st = world.teams[world.player].station;
    if (st && ctl.selected.has(st)) {
      const r = world.teams[world.player].rally;
      const a = view.project(st.pos.x, 0, st.pos.y);
      const b = view.project(r.x, 0, r.y);
      if (a.depth > 1 || b.depth > 1) return;
      g.strokeStyle = 'rgba(120,200,255,0.6)';
      g.setLineDash([6, 6]);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = '#78c8ff';
      g.beginPath();
      g.moveTo(b.x, b.y - 14);
      g.lineTo(b.x + 10, b.y - 10);
      g.lineTo(b.x, b.y - 6);
      g.fill();
      g.fillRect(b.x - 1, b.y - 14, 2, 14);
    }
  }
}
