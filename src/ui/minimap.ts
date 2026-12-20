import type { World } from '../sim/world';
import type { GameView } from '../render/view';
import type { CameraController } from '../input/camera';
import type { Controls } from '../input/controls';
import { TEAM_COLORS } from '../render/palette';
import { on } from '../input/lifecycle';

export class Minimap {
  private ctx: CanvasRenderingContext2D;
  private W: number;
  private H: number;
  private dragging = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private world: World,
    private view: GameView,
    cam: CameraController,
    private ctl: Controls,
  ) {
    const map = world.map;
    this.W = 260;
    this.H = Math.round((260 * map.halfHeight) / map.halfWidth);
    const dpr = Math.min(window.devicePixelRatio, 2);
    canvas.width = this.W * dpr;
    canvas.height = this.H * dpr;
    canvas.style.width = this.W + 'px';
    canvas.style.height = this.H + 'px';
    this.ctx = canvas.getContext('2d')!;
    this.ctx.scale(dpr, dpr);
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(canvas, 'pointerdown', (e) => {
      const p = this.toWorld(e);
      if (e.button === 0) {
        this.dragging = true;
        cam.jumpTo(p.x, p.y);
      } else if (e.button === 2) {
        const own = ctl.ownSelected().filter((u) => u.def.speed > 0);
        if (own.length) {
          world.commandMove(own, p.x, p.y, ctl.attackMoveArmed);
          ctl.attackMoveArmed = false;
          view.moveMarker(p.x, p.y, false);
        }
      }
      e.stopPropagation();
    });
    on(window, 'pointermove', (e) => {
      if (!this.dragging) return;
      const p = this.toWorld(e);
      cam.jumpTo(p.x, p.y);
    });
    on(window, 'pointerup', () => (this.dragging = false));
  }

  private toWorld(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width;
    const fy = (e.clientY - r.top) / r.height;
    const m = this.world.map;
    return { x: (fx * 2 - 1) * m.halfWidth, y: (fy * 2 - 1) * m.halfHeight };
  }

  private mx(x: number) {
    return ((x + this.world.map.halfWidth) / (2 * this.world.map.halfWidth)) * this.W;
  }

  private my(y: number) {
    return ((y + this.world.map.halfHeight) / (2 * this.world.map.halfHeight)) * this.H;
  }

  draw() {
    const g = this.ctx;
    const w = this.world;
    const s = this.W / (2 * w.map.halfWidth);
    g.clearRect(0, 0, this.W, this.H);
    g.fillStyle = 'rgba(4,8,16,0.9)';
    g.fillRect(0, 0, this.W, this.H);
    for (const n of w.map.nebulae) {
      g.fillStyle = 'rgba(150,90,230,0.25)';
      g.beginPath();
      g.arc(this.mx(n.x), this.my(n.y), n.r * s, 0, Math.PI * 2);
      g.fill();
    }
    for (const a of w.map.asteroids) {
      g.fillStyle = 'rgba(150,140,120,0.22)';
      g.beginPath();
      g.arc(this.mx(a.x), this.my(a.y), a.r * s, 0, Math.PI * 2);
      g.fill();
    }
    for (const n of w.nodes) {
      g.strokeStyle = n.owner === null ? '#facc15' : TEAM_COLORS[n.owner];
      g.lineWidth = 1.5;
      g.beginPath();
      const x = this.mx(n.pos.x), y = this.my(n.pos.y);
      g.moveTo(x, y - 5); g.lineTo(x + 5, y); g.lineTo(x, y + 5); g.lineTo(x - 5, y); g.closePath();
      g.stroke();
    }
    const P = w.player;
    for (const u of w.units) {
      if (u.dead || !u.visible[P] || u.role === 'mine') continue;
      const x = this.mx(u.pos.x), y = this.my(u.pos.y);
      g.fillStyle = this.ctl.selected.has(u) ? '#ffffff' : TEAM_COLORS[u.team];
      if (u.role === 'station') {
        g.fillRect(x - 5, y - 5, 10, 10);
        g.strokeStyle = '#000';
        g.strokeRect(x - 5, y - 5, 10, 10);
      } else {
        const r = u.isSmall ? 1 : u.cls === 'corvette' ? 1.8 : u.cls === 'frigate' ? 2.6 : 3.6;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
    }
    // camera footprint
    const corners = [
      [0, 0], [this.view.width, 0], [this.view.width, this.view.height], [0, this.view.height],
    ].map(([sx, sy]) => this.view.groundAt(sx, Math.max(sy, this.view.height * 0.05)));
    if (corners.every((c) => c)) {
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      g.lineWidth = 1;
      g.beginPath();
      corners.forEach((c, i) => (i ? g.lineTo(this.mx(c!.x), this.my(c!.y)) : g.moveTo(this.mx(c!.x), this.my(c!.y))));
      g.closePath();
      g.stroke();
    }
    g.strokeStyle = 'rgba(90,140,200,0.5)';
    g.strokeRect(0.5, 0.5, this.W - 1, this.H - 1);
  }
}
