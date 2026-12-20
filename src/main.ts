import './style.css';
import { Sfx } from './audio';
import { AICommander } from './sim/ai';
import type { FactionId } from './sim/defs';
import { MAP_ORRIN_GAP } from './sim/map';
import { World, type Difficulty, type GameEvent } from './sim/world';
import { GameView } from './render/view';
import { CameraController } from './input/camera';
import { Controls } from './input/controls';
import { on, resetListeners } from './input/lifecycle';
import { Overlay } from './ui/overlay';
import { Minimap } from './ui/minimap';
import { Hud } from './ui/hud';
import { CinematicDirector, Letterbox } from './render/cinematic';
import { MainMenu } from './menu/menu';
import { loadShipAssets, shipLoadState } from './render/shipAssets';
import { perf } from './ui/perf';
import { DEV } from './env';

const $ = (id: string) => document.getElementById(id)!;

interface Settings {
  faction: FactionId;
  difficulty: Difficulty;
}

class Game {
  world: World;
  ai: AICommander;
  view: GameView;
  cam: CameraController;
  controls: Controls;
  private overlay: Overlay;
  private minimap: Minimap;
  private hud: Hud;
  private last = performance.now();
  private running = true;
  paused = false;
  speed = 1;
  private endTimer = -1;
  /** Cinematic camera (V); null while the RTS camera drives the view. */
  cine: CinematicDirector | null = null;
  private letterbox = new Letterbox($('letterbox'));
  private static readonly NO_UNITS = new Set<never>();

  constructor(
    readonly settings: Settings,
    private sfx: Sfx,
    canvas: HTMLCanvasElement,
  ) {
    const enemy: FactionId = settings.faction === 'covenant' ? 'khar' : 'covenant';
    this.world = new World(MAP_ORRIN_GAP, [settings.faction, enemy], settings.difficulty, (Math.random() * 1e9) | 0);
    this.ai = new AICommander(this.world, 1, settings.difficulty);
    this.view = new GameView(canvas, this.world);
    this.cam = new CameraController(this.view.camera, this.world.map, canvas);
    const st = this.world.teams[0].station!;
    this.cam.jumpTo(st.pos.x + 260, st.pos.y);
    this.cam.distance = 760;
    this.controls = new Controls(canvas, this.world, this.view, this.cam, {
      onPause: () => this.togglePause(),
      onCommand: (k) => {
        if (k === 'error') sfx.ui('error');
        else if (k === 'select') sfx.ui('click');
        else sfx.ui('confirm');
      },
      onMessage: (t) => this.hud.message(t, 'info'),
      onCinematic: (on) => this.setCinematic(on),
    });
    this.overlay = new Overlay($('overlay') as HTMLCanvasElement);
    this.minimap = new Minimap($('minimap') as HTMLCanvasElement, this.world, this.view, this.cam, this.controls);
    this.hud = new Hud(this.world, this.controls, sfx, this.cam, this.view.renderer);
    on(window, 'resize', () => {
      this.view.resize();
      this.overlay.resize();
    });
    on(window, 'keydown', (e: KeyboardEvent) => {
      if (e.code === 'KeyM') $('muteBtn').textContent = sfx.toggleMute() ? '✕' : '♪';
      else if (e.code === 'Minus' || e.code === 'NumpadSubtract') stepSpeed(-1);
      else if (e.code === 'Equal' || e.code === 'NumpadAdd') stepSpeed(1);
    });
    this.hud.message(`Commander, the ${this.world.factionName(1)} fleet is approaching. Destroy their station.`, 'info');
    perf.attach(this.view);
    requestAnimationFrame(this.frame);
  }

  /** Enter / leave the cinematic camera. Leaving eases back to the RTS camera pose. */
  setCinematic(on: boolean) {
    if (on === !!this.cine) return;
    const cam = this.view.camera;
    if (on) {
      if (this.paused || this.world.winner !== null) return;
      this.cine = new CinematicDirector(cam, this.world);
      this.cine.start();
      this.cam.keys.clear();
      this.cam.enabled = false;
      this.controls.cinematic = true;
      this.letterbox.set(true, 'Cinematic camera · Space, Esc or click to exit');
    } else {
      const pose = { pos: cam.position.clone(), quat: cam.quaternion.clone(), fov: cam.fov };
      this.cine!.stop();
      this.cine!.dispose();
      this.cine = null;
      this.cam.blendFrom(pose.pos, pose.quat, pose.fov, 1.1);
      this.cam.enabled = true;
      this.controls.cinematic = false;
      this.letterbox.set(false);
    }
  }

  togglePause(force?: boolean) {
    if (this.world.winner !== null) return;
    if (force ?? !this.paused) this.setCinematic(false);
    this.paused = force ?? !this.paused;
    $('pause').classList.toggle('hidden', !this.paused);
    this.controls.enabled = !this.paused;
  }

  private frame = (now: number) => {
    if (!this.running) return;
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    perf.frameStart(now);
    const w = this.world;
    const cine = this.cine;
    if (!cine) {
      this.cam.update(dt);
      this.controls.update();
    }
    perf.lap('input');
    const simDt = this.paused || this.endTimer > 0 ? 0 : dt * this.speed;
    if (simDt > 0) {
      // fixed-size substeps, so 2× and 3× fight exactly like 1×
      const steps = Math.max(1, Math.ceil(simDt / 0.034));
      for (let i = 0; i < steps; i++) {
        this.ai.update(simDt / steps);
        w.update(simDt / steps);
      }
    }
    perf.lap('sim');
    const events = w.events;
    w.events = [];
    this.sfx.frame();
    this.view.handleEvents(events);
    this.handleEvents(events);
    if (cine) {
      cine.onEvents(events);
      cine.update(dt);
      this.letterbox.update(dt, cine.caption);
      const none = Game.NO_UNITS;
      this.view.sync(this.paused ? 0 : dt * this.speed, none, null, none);
    } else {
      this.view.sync(this.paused ? 0 : dt * this.speed, this.controls.selected, this.controls.hovered, this.controls.targetedUnits());
    }
    perf.lap('sync');
    this.view.render();
    perf.lap('render');
    if (!cine) {
      this.overlay.draw(w, this.view, this.controls);
      this.minimap.draw();
    }
    this.hud.update(dt);
    perf.lap('ui');
    perf.frameEnd();

    if (w.winner !== null) {
      if (this.endTimer < 0) this.endTimer = 3.5;
      this.endTimer -= dt;
      if (this.endTimer <= 0 && $('end').classList.contains('hidden')) this.showEnd();
    }
  };

  private volumeAt(x: number, y: number): number {
    // while the cinematic camera runs, listen from what it is looking at
    const l = this.cine ? this.cine.listener : { x: this.cam.target.x, y: this.cam.target.y, distance: this.cam.distance };
    const d = Math.hypot(x - l.x, y - l.y);
    const hear = 300 + l.distance * 0.8;
    const zoom = Math.max(0.25, Math.min(1, 900 / Math.max(1, l.distance)));
    return Math.max(0, 1 - d / hear) * zoom;
  }

  private handleEvents(events: GameEvent[]) {
    const P = this.world.player;
    for (const e of events) {
      switch (e.type) {
        case 'explode':
          this.sfx.explosion(e.size, this.volumeAt(e.x, e.y));
          break;
        case 'hardpointLost':
          this.sfx.explosion(8, this.volumeAt(e.x, e.y) * 0.8);
          break;
        case 'message':
          this.hud.message(e.text, e.tone);
          if (e.tone === 'bad') this.sfx.ui('alert');
          else if (e.tone === 'good') this.sfx.ui('good');
          break;
      }
    }
    for (const e of events) {
      if (e.type !== 'fire') continue;
      if (e.kind === 'fighterLaser' && Math.random() < 0.6) continue;
      const vol = this.volumeAt(e.x, e.y) * (e.team === P ? 0.8 : 1);
      this.sfx.fire(e.kind, vol);
    }
  }

  private showEnd() {
    this.setCinematic(false);
    const w = this.world;
    const win = w.winner === w.player;
    $('endTitle').textContent = win ? 'Victory' : 'Defeat';
    $('endTitle').className = win ? 'win' : 'lose';
    $('endText').textContent = win
      ? `The ${w.factionName(1)} station is destroyed. The sector is yours.`
      : `Our station has fallen. The ${w.factionName(1)} holds the sector.`;
    const [a, b] = w.teams.map((t) => t.stats);
    const m = Math.floor(w.time / 60), s = Math.floor(w.time % 60);
    $('endStats').innerHTML = `
      <span class="h"></span><span class="h">You</span><span class="h">Enemy</span>
      <span>Ships built</span><b>${a.built}</b><b>${b.built}</b>
      <span>Ships destroyed</span><b>${a.killed}</b><b>${b.killed}</b>
      <span>Ships lost</span><b>${a.lost}</b><b>${b.lost}</b>
      <span>Credits earned</span><b>${Math.round(a.creditsEarned)}</b><b>${Math.round(b.creditsEarned)}</b>
      <span>Battle time</span><b>${m}:${s.toString().padStart(2, '0')}</b><span></span>`;
    $('end').classList.remove('hidden');
    this.controls.enabled = false;
    this.sfx.ui(win ? 'good' : 'alert');
  }

  destroy() {
    if (this.cine) this.setCinematic(false);
    this.running = false;
    this.view.dispose();
  }
}

// ---------- menu wiring ----------

const sfx = new Sfx();
let game: Game | null = null;
const settings: Settings = { faction: 'covenant', difficulty: 'normal' };
const menu = new MainMenu(settings, sfx, () => start());
let launchPending = false;

// Blender-built ship models: load in the background while the menu runs; once they are in,
// the menu's backdrop battle is rebuilt with them. Anything missing stays procedural.
// (?procedural forces the old in-code models, for comparison)
const assets = new URLSearchParams(location.search).has('procedural')
  ? Promise.resolve(shipLoadState())
  : loadShipAssets((p) => menu.setLoad(p, launchPending));
void assets.then(() => {
  if (!launchPending) menu.refreshBackdrop();
});

function start() {
  sfx.init(); // inside the click's user gesture, so audio can start
  if (!shipLoadState().done && !new URLSearchParams(location.search).has('procedural')) {
    // never start a match with a half-loaded model set; loadShipAssets has its own timeout
    if (launchPending) return;
    launchPending = true;
    menu.setLoad(shipLoadState(), true);
    void assets.then(() => {
      launchPending = false;
      start();
    });
    return;
  }
  resetListeners();
  game?.destroy();
  menu.hide();
  // fresh canvas so the old WebGL context is released cleanly
  const old = $('gl');
  const canvas = document.createElement('canvas');
  canvas.id = 'gl';
  old.replaceWith(canvas);
  ['menu', 'pause', 'end'].forEach((id) => $(id).classList.add('hidden'));
  game = new Game({ ...settings }, sfx, canvas);
  setSpeed(($('speed') as HTMLSelectElement).value);
  if (DEV) (window as unknown as { __game: Game }).__game = game;
}

function toMenu() {
  resetListeners();
  game?.destroy();
  game = null;
  ['pause', 'end', 'hud'].forEach((id) => $(id).classList.add('hidden'));
  menu.show();
}

$('againBtn').addEventListener('click', start);
$('restartBtn').addEventListener('click', start);
$('quitBtn').addEventListener('click', toMenu);
$('endMenuBtn').addEventListener('click', toMenu);
$('resumeBtn').addEventListener('click', () => game?.togglePause(false));
$('menuBtn').addEventListener('click', () => game?.togglePause(true));
$('muteBtn').addEventListener('click', () => ($('muteBtn').textContent = sfx.toggleMute() ? '✕' : '♪'));
($('volume') as HTMLInputElement).addEventListener('input', (e) => sfx.setVolume(Number((e.target as HTMLInputElement).value)));
// game speed: the pause menu's select is the source of truth; the top-bar switch and -/+ follow it
const SPEEDS = ['1', '2', '3'];
function setSpeed(v: string) {
  const sel = $('speed') as HTMLSelectElement;
  sel.value = v;
  if (game) game.speed = Number(v);
  $('speedCtl').querySelectorAll<HTMLElement>('button').forEach((b) => b.classList.toggle('on', b.dataset.speed === v));
}
function stepSpeed(dir: number) {
  const i = SPEEDS.indexOf(($('speed') as HTMLSelectElement).value);
  const next = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i + dir))];
  if (next !== SPEEDS[i]) {
    setSpeed(next);
    sfx.ui('click');
  }
}
($('speed') as HTMLSelectElement).addEventListener('change', (e) => setSpeed((e.target as HTMLSelectElement).value));
$('speedCtl').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('button');
  if (b?.dataset.speed) {
    setSpeed(b.dataset.speed);
    sfx.ui('click');
  }
});

// dev convenience: ?autostart skips the menu
if (new URLSearchParams(location.search).has('autostart')) start();
else menu.show();
