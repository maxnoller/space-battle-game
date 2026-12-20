import type * as THREE from 'three';
import './perf.css';

/**
 * Performance panel. F3 (or `) cycles: off → compact → details → off. Clicking the panel
 * also opens or closes the details.
 *
 * Compact answers "is it smooth, and if not, why": FPS, frame time, 1% low, a sparkline,
 * and one verdict line naming the limit (GPU, a CPU system, or headroom left).
 * Details add the CPU split per system, GPU time, renderer load, scene counts, system info.
 *
 * Whoever owns the frame loop (the battle or the menu backdrop) calls
 *   perf.frameStart(now) → perf.lap('sim') … perf.lap('ui') → perf.frameEnd()
 * and brackets the WebGL work with perf.gpuBegin() / perf.gpuEnd().
 * A lap is one performance.now(), so timing stays on while the panel is closed;
 * GPU queries and DOM updates only run while it is open.
 */

export type Section = 'input' | 'sim' | 'sync' | 'render' | 'ui';
const SECTIONS: { id: Section; label: string; color: string }[] = [
  { id: 'sim', label: 'Simulation', color: '#ffb547' },
  { id: 'sync', label: 'Scene update', color: '#4ade80' },
  { id: 'render', label: 'Render submit', color: '#8fdcff' },
  { id: 'ui', label: 'HUD', color: '#f472b6' },
  { id: 'input', label: 'Camera', color: '#a78bfa' },
];

/** The loop the panel is reporting on. */
export interface PerfSource {
  renderer: THREE.WebGLRenderer;
  /** A few label/value pairs about the scene, read only while the details are open. */
  stats(): [string, string | number][];
}

/** 0 off, 1 compact, 2 details */
export type PerfMode = 0 | 1 | 2;

const HISTORY = 120; // frames in the sparkline and the section averages
const WINDOW = 4000; // ms of frames behind fps, 1% low and hitches
const TARGET = 1000 / 60;
const STORE_KEY = 'va.perfPanel';

interface TimerExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

class PerfMonitor {
  private _mode: PerfMode = 0;
  private root: HTMLDivElement | null = null;
  private graph: HTMLCanvasElement | null = null;
  private fields = new Map<string, HTMLElement>();

  private lastStart = 0;
  private lapT = 0;
  private cur: Record<Section, number> = { input: 0, sim: 0, sync: 0, render: 0, ui: 0 };
  /** per frame: interval, then one slot per section */
  private ring = new Float32Array(HISTORY * (1 + SECTIONS.length));
  private head = 0;
  private filled = 0;
  private recent: { t: number; dt: number }[] = [];
  private lastText = 0;

  private src: PerfSource | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private ext: TimerExt | null = null;
  private queries: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;
  private gpuMs = NaN;
  private gpuName = '';

  constructor() {
    try {
      const v = Number(localStorage.getItem(STORE_KEY));
      if (v === 1 || v === 2) this._mode = v;
    } catch {
      /* storage blocked */
    }
    // lives for the whole page, so it survives resetListeners() between battles
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3' || e.code === 'Backquote') {
        e.preventDefault();
        this.setMode(((this._mode + 1) % 3) as PerfMode);
      }
    });
    if (this._mode) queueMicrotask(() => this.build());
  }

  get mode() {
    return this._mode;
  }

  setMode(m: PerfMode) {
    this._mode = m;
    try {
      localStorage.setItem(STORE_KEY, String(m));
    } catch {
      /* storage blocked */
    }
    if (m) this.build();
    if (this.root) {
      this.root.classList.toggle('hidden', m === 0);
      this.root.classList.toggle('open', m === 2);
      this.lastText = 0; // refresh text on the next frame
    }
    if (!m) this.dropQueries();
    window.dispatchEvent(new CustomEvent('perfpanel', { detail: m }));
  }

  /** Point the panel at the loop that is now running (a new battle or the menu backdrop). */
  attach(src: PerfSource | null) {
    this.dropQueries();
    this.src = src;
    this.gl = null;
    this.ext = null;
    this.gpuMs = NaN;
    this.recent = [];
    this.filled = 0;
    this.lastStart = 0;
    if (!src) return;
    const gl = src.renderer.getContext();
    if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) {
      this.gl = gl;
      this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null;
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const raw = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      // "ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 (0x…) Direct3D11 …)" → "NVIDIA GeForce RTX 3070"
      const m = raw.match(/^ANGLE \([^,]*,\s*([^,(]+)/);
      this.gpuName = (m ? m[1] : raw).trim();
    }
  }

  detach(src: PerfSource) {
    if (this.src === src) this.attach(null);
  }

  frameStart(now: number) {
    if (this.lastStart > 0) this.recent.push({ t: now, dt: now - this.lastStart });
    this.lastStart = now;
    this.lapT = performance.now();
    for (const s of SECTIONS) this.cur[s.id] = 0;
  }

  /** Charge the time since the previous lap (or frameStart) to a section. */
  lap(s: Section) {
    const t = performance.now();
    this.cur[s] += t - this.lapT;
    this.lapT = t;
  }

  frameEnd() {
    const r = this.recent;
    const now = this.lastStart;
    while (r.length && r[0].t < now - WINDOW) r.shift();
    const o = this.head * (1 + SECTIONS.length);
    this.ring[o] = r.length ? r[r.length - 1].dt : 0;
    SECTIONS.forEach((s, i) => (this.ring[o + 1 + i] = this.cur[s.id]));
    this.head = (this.head + 1) % HISTORY;
    this.filled = Math.min(HISTORY, this.filled + 1);
    if (!this._mode || !this.root) return;
    this.pollGpu();
    this.drawGraph();
    if (now - this.lastText > 250) {
      this.lastText = now;
      this.writeText();
    }
  }

  gpuBegin() {
    if (!this._mode || !this.gl || !this.ext || this.active) return;
    const q = this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }

  gpuEnd() {
    if (!this.active || !this.gl || !this.ext) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.queries.push(this.active);
    this.active = null;
  }

  private pollGpu() {
    const gl = this.gl, ext = this.ext;
    if (!gl || !ext) return;
    // results arrive a few frames late; read every finished query, oldest first
    while (this.queries.length) {
      const q = this.queries[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      const ms = (gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6;
      gl.deleteQuery(q);
      this.queries.shift();
      if (!disjoint) this.gpuMs = Number.isNaN(this.gpuMs) ? ms : this.gpuMs * 0.85 + ms * 0.15;
    }
    if (this.queries.length > 8) {
      // the driver fell behind; drop the backlog rather than grow it
      for (const q of this.queries) gl.deleteQuery(q);
      this.queries = [];
    }
  }

  private dropQueries() {
    const gl = this.gl;
    if (gl && this.ext && this.active) gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    if (gl) for (const q of this.queries) gl.deleteQuery(q);
    this.queries = [];
    this.active = null;
  }

  // ---------- DOM ----------

  private build() {
    if (this.root) return;
    const el = document.createElement('div');
    el.id = 'perf';
    el.title = 'Click or F3 for details';
    el.innerHTML = `
      <div class="pf-top">
        <div class="pf-fps"><b data-f="fps">–</b><span>fps</span></div>
        <div class="pf-sub">
          <div><b data-f="ms">–</b> ms</div>
          <div><b data-f="low">–</b> 1% low</div>
        </div>
        <canvas class="pf-graph" width="${HISTORY}" height="34"></canvas>
      </div>
      <div class="pf-verdict" data-f="verdict"></div>
      <div class="pf-more">
        <div class="pf-sec"><span>CPU</span><b data-f="cpu"></b><span>GPU</span><b data-f="gpu"></b></div>
        <div class="pf-bar" data-f="bar"></div>
        <div class="pf-rows">${SECTIONS.map(
          (s) => `<div class="pf-row" data-row="${s.id}"><i style="background:${s.color}"></i><span>${s.label}</span><b data-f="s-${s.id}"></b></div>`,
        ).join('')}</div>
        <div class="pf-sec"><span>Renderer</span></div>
        <div class="pf-grid" data-f="render"></div>
        <div class="pf-sec"><span>Scene</span></div>
        <div class="pf-grid" data-f="scene"></div>
        <div class="pf-sec"><span>System</span></div>
        <div class="pf-grid" data-f="sys"></div>
      </div>
      <div class="pf-foot"><span class="pf-key">F3</span><span class="pf-hint"></span></div>`;
    el.addEventListener('pointerdown', (e) => e.stopPropagation());
    el.addEventListener('click', () => this.setMode(this._mode === 2 ? 1 : 2));
    document.body.appendChild(el);
    this.root = el;
    this.graph = el.querySelector('canvas');
    el.querySelectorAll<HTMLElement>('[data-f]').forEach((n) => this.fields.set(n.dataset.f!, n));
    el.classList.toggle('hidden', this._mode === 0);
    el.classList.toggle('open', this._mode === 2);
  }

  private set(k: string, v: string) {
    const n = this.fields.get(k);
    if (n && n.textContent !== v) n.textContent = v;
  }

  private html(k: string, v: string) {
    const n = this.fields.get(k);
    if (n && n.innerHTML !== v) n.innerHTML = v;
  }

  private grid(k: string, rows: [string, string | number][]) {
    this.html(k, rows.map(([a, b]) => `<span>${a}</span><b>${typeof b === 'number' ? fmt(b) : b}</b>`).join(''));
  }

  /** Average ms per section over the last 30 frames. */
  private sectionAverages(): number[] {
    const n = Math.min(30, this.filled);
    const stride = 1 + SECTIONS.length;
    return SECTIONS.map((_, i) => {
      let sum = 0;
      for (let k = 1; k <= n; k++) sum += this.ring[((this.head - k + HISTORY) % HISTORY) * stride + 1 + i];
      return n ? sum / n : 0;
    });
  }

  private writeText() {
    const r = this.recent;
    if (!r.length) return;
    const sorted = r.map((f) => f.dt).sort((a, b) => b - a);
    const frame = sorted.reduce((a, b) => a + b, 0) / sorted.length;
    const worst = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 100)));
    const low = 1000 / (worst.reduce((a, b) => a + b, 0) / worst.length);
    const tone = frame > 1000 / 28 ? 'bad' : frame > 1000 / 50 ? 'warn' : 'good';
    this.root!.dataset.tone = tone;
    this.set('fps', Math.round(1000 / frame).toString());
    this.set('ms', frame.toFixed(1));
    this.set('low', Math.round(low).toString());

    const secs = this.sectionAverages();
    const cpu = secs.reduce((a, b) => a + b, 0);
    const gpu = this.gpuMs;
    const top = secs.indexOf(Math.max(...secs));
    this.html('verdict', verdict(frame, cpu, gpu, SECTIONS[top].label, secs[top], this.ext !== null));
    this.root!.querySelector('.pf-hint')!.textContent = this._mode === 2 ? 'less' : 'details';
    if (this._mode !== 2) return;

    // ---- details ----
    this.set('cpu', cpu.toFixed(1) + ' ms');
    this.set('gpu', !this.ext ? 'n/a' : Number.isNaN(gpu) ? '…' : gpu.toFixed(1) + ' ms');
    const span = Math.max(cpu, TARGET);
    this.html(
      'bar',
      SECTIONS.map((s, i) => `<i style="width:${((secs[i] / span) * 100).toFixed(1)}%;background:${s.color}"></i>`).join('') +
        `<u style="left:${((TARGET / span) * 100).toFixed(1)}%"></u>`,
    );
    SECTIONS.forEach((s, i) => {
      this.set(`s-${s.id}`, secs[i].toFixed(1));
      // keep the list short: only systems costing a measurable share
      this.root!.querySelector<HTMLElement>(`[data-row="${s.id}"]`)!.classList.toggle('dim', secs[i] < 0.05 * Math.max(cpu, 1));
    });

    const sys: [string, string | number][] = [];
    const src = this.src;
    if (src) {
      const info = src.renderer.info;
      this.grid('render', [
        ['Draw calls', info.render.calls],
        ['Triangles', info.render.triangles],
        ['Textures', info.memory.textures],
        ['Shaders', info.programs?.length ?? 0],
      ]);
      this.grid('scene', src.stats());
      const c = src.renderer.domElement;
      sys.push(['Resolution', `${c.width}×${c.height}`]);
    }
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
    if (mem) sys.push(['JS heap', mb(mem.usedJSHeapSize)]);
    sys.push(['Hitches', `${sorted.filter((d) => d > 50).length} <small>in 4 s</small>`]);
    if (this.gpuName) sys.push(['GPU', `<em>${esc(this.gpuName)}</em>`]);
    this.grid('sys', sys);
  }

  private drawGraph() {
    const c = this.graph;
    if (!c) return;
    const g = c.getContext('2d')!;
    const W = c.width, H = c.height;
    const MAX = 50; // ms at the top
    const stride = 1 + SECTIONS.length;
    g.clearRect(0, 0, W, H);
    for (let k = 0; k < this.filled; k++) {
      const dt = this.ring[((this.head - this.filled + k + HISTORY) % HISTORY) * stride];
      const h = Math.max(1, Math.min(1, dt / MAX) * H);
      g.fillStyle = dt > 1000 / 28 ? '#f05252' : dt > 1000 / 50 ? '#ffb547' : 'rgba(143,220,255,0.55)';
      g.fillRect(W - this.filled + k, H - h, 1, h);
    }
    g.fillStyle = 'rgba(74,222,128,0.7)'; // 60 fps line
    g.fillRect(0, Math.round(H - (TARGET / MAX) * H), W, 1);
  }
}

/** One line on what limits the frame rate, with the number that proves it. */
function verdict(frame: number, cpu: number, gpu: number, topLabel: string, topMs: number, gpuTimed: boolean): string {
  const hasGpu = gpuTimed && !Number.isNaN(gpu);
  const busiest = Math.max(cpu, hasGpu ? gpu : 0);
  if (frame < 1000 / 55) {
    const room = TARGET - busiest;
    return room > 2 ? `<i class="ok"></i>Smooth · ${room.toFixed(0)} ms to spare` : `<i class="ok"></i>Smooth · near the limit`;
  }
  if (hasGpu && gpu > cpu) return `<i class="lim"></i>GPU-bound · ${gpu.toFixed(0)} ms/frame`;
  if (cpu > frame * 0.5) return `<i class="lim"></i>CPU · ${topLabel} ${topMs.toFixed(0)} ms`;
  if (!hasGpu) return `<i class="lim"></i>Likely GPU · CPU only ${cpu.toFixed(0)} ms`;
  return `<i class="lim"></i>Uneven · CPU ${cpu.toFixed(0)}, GPU ${gpu.toFixed(0)} ms`;
}

function fmt(n: number) {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e4) return (n / 1e3).toFixed(0) + 'k';
  return Math.round(n).toLocaleString('en-US');
}

function mb(b: number) {
  return Math.round(b / 1048576) + ' MB';
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

export const perf = new PerfMonitor();
