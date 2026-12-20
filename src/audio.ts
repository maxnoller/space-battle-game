import type { WeaponKind } from './sim/defs';

/** Tiny WebAudio synth for weapons, explosions and UI blips. No audio files needed. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private budget = 0;
  volume = 0.5;
  muted = false;

  init() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 6;
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(comp).connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // browsers keep audio suspended until a real user gesture
    const resume = () => {
      if (this.ctx?.state === 'suspended') void this.ctx.resume();
    };
    window.addEventListener('pointerdown', resume);
    window.addEventListener('keydown', resume);
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.master) this.master.gain.value = this.muted ? 0 : v;
  }

  toggleMute() {
    this.muted = !this.muted;
    this.setVolume(this.volume);
    return this.muted;
  }

  /** Call once per frame: limits how many sounds can start in one frame. */
  frame() {
    this.budget = 7;
  }

  private ok(vol: number) {
    if (!this.ctx || this.muted || vol < 0.03 || this.budget <= 0) return false;
    this.budget--;
    return true;
  }

  fire(kind: WeaponKind, vol: number) {
    if (!this.ok(vol)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    let f0 = 1400, f1 = 200, dur = 0.12, type: OscillatorType = 'sawtooth', gain = 0.12;
    switch (kind) {
      case 'fighterLaser': f0 = 2200; f1 = 600; dur = 0.07; type = 'square'; gain = 0.05; break;
      case 'laser': f0 = 1500; f1 = 250; dur = 0.12; break;
      case 'heavyLaser': f0 = 500; f1 = 60; dur = 0.35; gain = 0.22; break;
      case 'ion': f0 = 300; f1 = 1200; dur = 0.3; type = 'triangle'; gain = 0.18; break;
      case 'flak': this.thump(vol * 0.5, 0.08, 900); return;
      case 'missile': case 'torpedo': this.whoosh(vol, kind === 'torpedo' ? 0.5 : 0.35); return;
    }
    o.type = type;
    o.frequency.setValueAtTime(f0 * (0.95 + Math.random() * 0.1), t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(gain * vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private whoosh(vol: number, dur: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25 * vol, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur);
  }

  private thump(vol: number, dur: number, freq: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5 * vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur);
  }

  explosion(size: number, vol: number) {
    if (!this.ok(vol)) return;
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const dur = Math.min(3, 0.4 + size * 0.04);
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(Math.max(300, 2000 - size * 25), t);
    f.frequency.exponentialRampToValueAtTime(60, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(1, 0.3 + size * 0.02) * vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + dur);
    // low boom
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(30, t + dur * 0.6);
    og.gain.setValueAtTime(Math.min(0.6, size * 0.015) * vol, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.6);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + dur);
  }

  ui(kind: 'click' | 'confirm' | 'error' | 'alert' | 'good') {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const notes: Record<typeof kind, [number, number, number]> = {
      click: [880, 0.04, 0.05],
      confirm: [660, 0.08, 0.06],
      error: [180, 0.18, 0.08],
      alert: [440, 0.3, 0.08],
      good: [990, 0.2, 0.06],
    };
    const [f, dur, gain] = notes[kind];
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = kind === 'error' ? 'square' : 'sine';
    o.frequency.setValueAtTime(f, t);
    if (kind === 'good' || kind === 'confirm') o.frequency.setValueAtTime(f * 1.5, t + dur * 0.5);
    if (kind === 'alert') o.frequency.setValueAtTime(f * 0.75, t + dur * 0.5);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
}
