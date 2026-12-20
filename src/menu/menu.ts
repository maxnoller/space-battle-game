import '../fonts';
import './menu.css';
import type { Sfx } from '../audio';
import { FACTIONS as FACTION_DEFS, type FactionId } from '../sim/defs';
import type { Difficulty } from '../sim/world';
import { perf, type PerfMode } from '../ui/perf';
import { DEV } from '../env';
import { CinematicDirector } from '../render/cinematic';
import { MenuBackdrop, type DriverFactory } from './backdrop';
import type { LoadProgress } from '../render/shipAssets';

export interface MenuSettings {
  faction: FactionId;
  difficulty: Difficulty;
}

type Page = 'skirmish' | 'howto' | 'settings';

const PAGES: { id: Page; name: string; code: string }[] = [
  { id: 'skirmish', name: 'Skirmish', code: 'SK-01' },
  { id: 'howto', name: 'Field manual', code: 'FM-02' },
  { id: 'settings', name: 'Settings', code: 'ST-03' },
];

const FACTION_TEXT: Record<FactionId, string> = {
  covenant: 'Disciplined naval fleet of the inner worlds. Strong shields, steady lines.',
  khar: 'Predatory raiders from the outer dark. Tough hulls, harder hits, faster ships.',
};

const DIFFS: { id: Difficulty; name: string }[] = [
  { id: 'easy', name: 'Easy' },
  { id: 'normal', name: 'Normal' },
  { id: 'hard', name: 'Hard' },
];

const EMBLEM: Record<FactionId, string> = {
  covenant: `<svg viewBox="0 0 64 64"><g fill="currentColor"><circle cx="32" cy="32" r="8"/><path d="M32 6l3 14h-6zM32 58l-3-14h6zM6 32l14-3v6zM58 32l-14 3v-6z"/><path d="M14 14l11 7-4 4zM50 50l-11-7 4-4zM50 14l-7 11-4-4zM14 50l7-11 4 4z" opacity=".6"/></g><circle cx="32" cy="32" r="15" fill="none" stroke="currentColor" stroke-width="2"/></svg>`,
  khar: `<svg viewBox="0 0 64 64"><g fill="currentColor"><path d="M8 12h48L32 58zM18 18l14 28 14-28z" fill-rule="evenodd"/><path d="M24 4l6 16-4 1zM40 4l-6 16 4 1zM32 2l2 18h-4z"/></g></svg>`,
};

const $ = (id: string) => document.getElementById(id)!;

/** 10-segment bar; a 1.0 multiplier lights 6 segments. */
function bar(label: string, mult: number) {
  const lit = Math.round(6 + (mult - 1) * 20);
  const segs = Array.from({ length: 10 }, (_, i) => `<i class="${i < lit ? 'on' : ''}"></i>`).join('');
  const pct = Math.round((mult - 1) * 100);
  return `<div class="m-stat"><span>${label}</span><div class="m-segs">${segs}</div><b class="${pct > 0 ? 'up' : pct < 0 ? 'down' : ''}">${pct > 0 ? '+' : ''}${pct}%</b></div>`;
}

/** Main menu: a live cinematic battle in the background, a holographic panel UI on top. */
export class MainMenu {
  private backdrop: MenuBackdrop | null = null;
  private page: Page | null = null;
  private raf = 0;
  private root = $('menu');
  private driverFactory: DriverFactory = (camera, world) => new CinematicDirector(camera, world, { menu: true });

  constructor(
    readonly settings: MenuSettings,
    private sfx: Sfx,
    private onLaunch: () => void,
  ) {
    window.addEventListener('resize', () => this.backdrop?.resize());
    window.addEventListener('keydown', (e) => {
      if (this.root.classList.contains('hidden')) return;
      if (e.code === 'Escape' && this.page) this.setPage(null);
    });
    // F3 while the settings page is open: keep its Off/On buttons in step
    window.addEventListener('perfpanel', () =>
      this.root.querySelectorAll<HTMLElement>('[data-perf]').forEach((b) => b.classList.toggle('on', Number(b.dataset.perf) === perf.mode)),
    );
  }

  useDriver(f: DriverFactory) {
    this.driverFactory = f;
    this.backdrop?.setDriver(f);
  }

  /** Ship model loading readout (bottom of the left column). */
  setLoad(p: LoadProgress, launching = false) {
    this.load = p;
    this.launching = launching;
    this.renderLoad();
  }

  private load: LoadProgress | null = null;
  private launching = false;

  private renderLoad() {
    const el = this.root.querySelector<HTMLElement>('.m-load');
    const p = this.load;
    if (!el || !p) return;
    const n = p.loaded + p.failed;
    const frac = p.total ? n / p.total : p.done ? 1 : 0;
    let text: string;
    if (!p.done) text = `${this.launching ? 'Launching once fleet models load' : 'Loading fleet models'} · ${n}/${p.total || '…'}`;
    else if (!p.total || p.loaded === 0) text = 'Procedural fleet models';
    else if (p.failed || p.loaded + p.failed < p.total) text = `Fleet models ready · ${p.loaded}/${p.total} (rest procedural)`;
    else text = 'Fleet models ready';
    el.querySelector('span')!.textContent = text;
    el.querySelector<HTMLElement>('i')!.style.width = `${Math.round(frac * 100)}%`;
    el.classList.toggle('done', p.done);
  }

  /** Rebuild the live backdrop battle (e.g. once the GLB models have loaded). */
  refreshBackdrop() {
    if (this.root.classList.contains('hidden') || !this.backdrop) return;
    this.startBackdrop();
  }

  show() {
    this.root.classList.remove('hidden');
    this.startBackdrop();
    this.render();
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.tick);
  }

  private startBackdrop() {
    const old = $('gl');
    const canvas = document.createElement('canvas');
    canvas.id = 'gl';
    old.replaceWith(canvas);
    this.backdrop?.destroy();
    this.backdrop = new MenuBackdrop(canvas, this.driverFactory, ['covenant', 'khar']);
    if (DEV) (window as unknown as { __menu: MenuBackdrop }).__menu = this.backdrop;
  }

  hide() {
    cancelAnimationFrame(this.raf);
    this.backdrop?.destroy();
    this.backdrop = null;
    this.root.classList.add('hidden');
  }

  // ---------- markup ----------

  private render() {
    this.root.className = 'screen';
    this.root.innerHTML = `
      <div class="m-vignette"></div>
      <div class="m-side">
        <div class="m-logo">
          <h1>VOID ARMADA</h1>
          <div class="m-logo-sub">FLEET COMMAND</div>
        </div>
        <nav class="m-nav">
          ${PAGES.map((p, i) => `<button data-page="${p.id}"><em>0${i + 1}</em><span>${p.name}</span></button>`).join('')}
        </nav>
      </div>
      <div class="m-load"><span></span><b><i></i></b></div>
      <section class="m-panel hidden"><div class="m-panel-in"></div></section>
      <div class="m-caption"><span class="m-cap-tag">VISUAL</span><span class="m-cap-text"></span></div>`;
    this.wire();
    this.renderLoad();
  }

  private panelHTML(p: Page): string {
    const meta = PAGES.find((x) => x.id === p)!;
    const head = `<header class="m-head"><span class="m-title">${meta.name}</span><span class="m-dash"></span><span class="m-code">${meta.code}</span></header>`;
    if (p === 'skirmish') {
      const cards = (['covenant', 'khar'] as FactionId[])
        .map((f) => {
          const d = FACTION_DEFS[f];
          return `<button class="m-fac ${f} ${this.settings.faction === f ? 'sel' : ''}" data-faction="${f}">
            <div class="m-fac-top"><span class="m-emblem">${EMBLEM[f]}</span><span class="m-fac-name">${d.name}</span></div>
            <p>${FACTION_TEXT[f]}</p>
            ${bar('Shields', d.shieldMult)}${bar('Hull', d.hullMult)}${bar('Damage', d.damageMult)}${bar('Speed', d.speedMult)}
          </button>`;
        })
        .join('');
      return `${head}
        <div class="m-label">Faction</div>
        <div class="m-facs">${cards}</div>
        <div class="m-row">
          <div><div class="m-label">Opponent</div>
            <div class="m-seg">${DIFFS.map((d) => `<button data-diff="${d.id}" class="${this.settings.difficulty === d.id ? 'on' : ''}">${d.name}</button>`).join('')}</div></div>
          <div><div class="m-label">Sector</div><div class="m-map">Orrin Gap <span>1v1 · asteroid chokepoints</span></div></div>
        </div>
        <button class="m-launch" data-launch><span>Launch skirmish</span><i>›››</i></button>`;
    }
    if (p === 'howto') {
      return `${head}<div class="m-howto">${($('howto') as HTMLTemplateElement).innerHTML}</div>`;
    }
    const vol = ($('volume') as HTMLInputElement).value;
    const speed = ($('speed') as HTMLSelectElement).value;
    return `${head}
      <div class="m-set"><span>Master volume</span><input data-set="volume" type="range" min="0" max="1" step="0.05" value="${vol}" /></div>
      <div class="m-set"><span>Game speed</span><div class="m-seg">${[['1', 'Normal'], ['2', 'Fast'], ['3', 'Fastest']]
        .map(([v, n]) => `<button data-speed="${v}" class="${v === speed ? 'on' : ''}">${n}</button>`)
        .join('')}</div></div>
      <div class="m-set"><span>Performance panel</span><div class="m-seg">${[['0', 'Off'], ['1', 'Compact'], ['2', 'Details']]
        .map(([v, n]) => `<button data-perf="${v}" class="${Number(v) === perf.mode ? 'on' : ''}">${n}</button>`)
        .join('')}</div></div>
      <p class="m-note">Press <b>M</b> in battle to mute, <b>Space</b> for the cinematic camera, <b>F3</b> for the performance panel (press again for details).</p>`;
  }

  private setPage(p: Page | null) {
    this.page = p;
    const panel = this.root.querySelector<HTMLElement>('.m-panel')!;
    const inner = panel.querySelector<HTMLElement>('.m-panel-in')!;
    this.root.querySelectorAll<HTMLElement>('[data-page]').forEach((b) => b.classList.toggle('on', b.dataset.page === p));
    if (!p) {
      panel.classList.add('hidden');
      return;
    }
    inner.innerHTML = this.panelHTML(p);
    panel.classList.remove('hidden');
    // replay the hologram "projection" animation
    panel.classList.remove('open');
    panel.getBoundingClientRect(); // force a reflow
    panel.classList.add('open');
  }

  private wire() {
    this.root.onclick = (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!el) return;
      const d = el.dataset;
      if (d.page) {
        this.sfx.ui('click');
        this.setPage(this.page === d.page ? null : (d.page as Page));
      } else if (d.faction) {
        this.sfx.ui('click');
        this.settings.faction = d.faction as FactionId;
        this.root.querySelectorAll<HTMLElement>('[data-faction]').forEach((b) => b.classList.toggle('sel', b === el));
      } else if (d.diff) {
        this.sfx.ui('click');
        this.settings.difficulty = d.diff as Difficulty;
        this.root.querySelectorAll<HTMLElement>('[data-diff]').forEach((b) => b.classList.toggle('on', b === el));
      } else if (d.speed) {
        this.sfx.ui('click');
        ($('speed') as HTMLSelectElement).value = d.speed;
        this.root.querySelectorAll<HTMLElement>('[data-speed]').forEach((b) => b.classList.toggle('on', b === el));
      } else if (d.perf) {
        this.sfx.ui('click');
        perf.setMode(Number(d.perf) as PerfMode);
      } else if (d.launch !== undefined) {
        this.sfx.ui('confirm');
        this.onLaunch();
      }
    };
    this.root.oninput = (e) => {
      const el = e.target as HTMLInputElement;
      if (el.dataset.set === 'volume') {
        ($('volume') as HTMLInputElement).value = el.value;
        this.sfx.setVolume(Number(el.value));
      }
    };
  }

  // ---------- live readouts ----------

  private lastCaption: string | null = '';

  private tick = () => {
    this.raf = requestAnimationFrame(this.tick);
    const b = this.backdrop;
    if (!b) return;
    const cap = b.caption;
    if (cap !== this.lastCaption) {
      this.lastCaption = cap;
      const box = this.root.querySelector<HTMLElement>('.m-caption');
      if (box) {
        box.classList.remove('show');
        if (cap) {
          box.querySelector('.m-cap-text')!.textContent = cap;
          box.getBoundingClientRect(); // force a reflow
          box.classList.add('show');
        }
      }
    }
  };
}
