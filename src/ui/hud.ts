import { ABILITIES, BUILDABLE, STATION_LEVELS, getDef, maxWeaponRange, type Role, type UnitDef } from '../sim/defs';
import type { Unit } from '../sim/unit';
import type { World } from '../sim/world';
import { ABILITY_KEYS, selectionAbilities, type Controls } from '../input/controls';
import type { Sfx } from '../audio';
import type { CameraController } from '../input/camera';
import { on } from '../input/lifecycle';
import { COUNTERS, ICONS } from './icons';
import { getSchematic } from './schematic';
import type * as THREE from 'three';

export { ICONS };

const MATCHUPS: Record<string, [string, string]> = {
  interceptor: ['Bombers, fighters', 'Corvettes, flak'],
  bomber: ['Frigates, capitals, stations', 'Interceptors, corvettes'],
  corvette: ['Fighters, bombers', 'Frigates'],
  frigate: ['Corvettes', 'Bombers, capitals'],
  cruiser: ['Frigates, corvettes', 'Bombers'],
  battleship: ['Capitals, frigates', 'Bomber swarms'],
};

const SCH_W = 210;
const svg = (d: string) => `<svg class="gl" viewBox="0 0 16 16"><path d="${d}" fill-rule="evenodd"/></svg>`;
const GLYPH = {
  shield: svg('M8 1 L14 3.5 V8 C14 11.5 11.4 14 8 15 C4.6 14 2 11.5 2 8 V3.5 Z'),
  noShield: svg('M8 1 L14 3.5 V8 C14 11.5 11.4 14 8 15 C4.6 14 2 11.5 2 8 V3.5 Z M3 2 L13.5 14.5 L12.5 15.3 L2 2.8 Z'),
  hull: svg('M2 4 L8 1 L14 4 V12 L8 15 L2 12 Z M5 5.5 V10.5 L8 12 L11 10.5 V5.5 L8 4 Z'),
  up: svg('M8 3 L14 10 H10 V13 H6 V10 H2 Z'),
  down: svg('M8 13 L14 6 H10 V3 H6 V6 H2 Z'),
  target: svg('M7 1 H9 V4.1 A4 4 0 0 1 11.9 7 H15 V9 H11.9 A4 4 0 0 1 9 11.9 V15 H7 V11.9 A4 4 0 0 1 4.1 9 H1 V7 H4.1 A4 4 0 0 1 7 4.1 Z M8 6 A2 2 0 1 0 8.01 6 Z'),
  move: svg('M2 7 H10 V3.5 L15 8 L10 12.5 V9 H2 Z'),
};
const HP_LETTER: Record<string, string> = { weapon: 'W', shield: 'S', engine: 'E', hangar: 'H' };

function icon(role: Role, cls = ''): string {
  return `<svg class="ico ${cls}" viewBox="0 0 40 40"><path d="${ICONS[role]}" fill-rule="evenodd"/></svg>`;
}

function fmtTime(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function setHTML(el: HTMLElement, html: string) {
  if ((el as unknown as { _h?: string })._h === html) return;
  (el as unknown as { _h?: string })._h = html;
  el.innerHTML = html;
}

const $ = (id: string) => document.getElementById(id)!;

export class Hud {
  private slowTimer = 0;
  private messages: { el: HTMLElement; t: number }[] = [];

  constructor(
    private world: World,
    private ctl: Controls,
    sfx: Sfx,
    cam: CameraController,
    private renderer: THREE.WebGLRenderer | null = null,
  ) {
    $('hud').classList.remove('hidden');
    $('buildGrid').onclick = (e) => {
      const b = (e.target as HTMLElement).closest('[data-build]') as HTMLElement | null;
      if (!b) return;
      const role = b.dataset.build as Role | 'upgrade';
      if (role === 'upgrade') {
        if (world.queueUpgrade(world.player)) sfx.ui('confirm');
        else {
          sfx.ui('error');
          this.message('Cannot upgrade right now', 'bad');
        }
        return;
      }
      const chk = world.canBuild(world.player, role);
      if (chk.ok && world.queueUnit(world.player, role)) sfx.ui('confirm');
      else {
        sfx.ui('error');
        this.message(chk.reason ?? 'Cannot build', 'bad');
      }
    };
    $('queue').onclick = (e) => {
      const q = (e.target as HTMLElement).closest('[data-q]') as HTMLElement | null;
      if (!q) return;
      world.cancelQueue(world.player, Number(q.dataset.q));
      sfx.ui('click');
    };
    $('selection').onclick = (e) => {
      const t = e.target as HTMLElement;
      const ab = t.closest('[data-ability]') as HTMLElement | null;
      if (ab) {
        ctl.triggerAbility(Number(ab.dataset.ability));
        return;
      }
      const grp = t.closest('[data-role]') as HTMLElement | null;
      if (grp) {
        const role = grp.dataset.role;
        ctl.selected = new Set([...ctl.selected].filter((u) => u.role === role));
        sfx.ui('click');
        return;
      }
      const focus = t.closest('[data-focus]') as HTMLElement | null;
      if (focus) ctl.centerOnSelection();
    };
    // tooltips
    on(document, 'mouseover', (e) => {
      const el = (e.target as HTMLElement).closest?.('[data-tip]') as HTMLElement | null;
      const tip = $('tooltip');
      if (!el) {
        tip.classList.add('hidden');
        return;
      }
      tip.innerHTML = this.tipFor(el.dataset.tip!);
      tip.classList.remove('hidden');
      const r = el.getBoundingClientRect();
      const tr = tip.getBoundingClientRect();
      tip.style.left = Math.max(8, Math.min(window.innerWidth - tr.width - 8, r.left + r.width / 2 - tr.width / 2)) + 'px';
      tip.style.top = Math.max(8, r.top - tr.height - 10) + 'px';
    });
    const mines = $('mines').parentElement!;
    mines.classList.toggle('hidden', world.nodes.length === 0);
    mines.onclick = () => {
      const st = world.teams[world.player].station;
      if (st) cam.focus(st.pos.x, st.pos.y);
    };
  }

  message(text: string, tone: 'good' | 'bad' | 'info') {
    const el = document.createElement('div');
    el.className = `msg ${tone}`;
    el.textContent = text;
    $('messages').prepend(el);
    this.messages.unshift({ el, t: 7 });
    while (this.messages.length > 6) this.messages.pop()!.el.remove();
  }

  update(dt: number) {
    const w = this.world;
    const P = w.player;
    const ts = w.teams[P];
    $('credits').textContent = Math.floor(ts.credits).toLocaleString();
    $('income').textContent = `+${(w.income(P) * 60).toFixed(0)}/min`;
    const used = w.popUsed(P);
    const cap = w.popCap(P);
    $('pop').textContent = `${used} / ${cap}`;
    $('pop').classList.toggle('warn', used >= cap);
    $('level').textContent = `Level ${ts.station?.level ?? '-'}`;
    $('mines').textContent = `${w.nodes.filter((n) => n.owner === P).length} / ${w.nodes.length}`;
    $('clock').textContent = fmtTime(w.time);

    this.messages = this.messages.filter((m) => {
      m.t -= dt;
      if (m.t < 1) m.el.style.opacity = String(Math.max(0, m.t));
      if (m.t <= 0) {
        m.el.remove();
        return false;
      }
      return true;
    });

    this.slowTimer -= dt;
    if (this.slowTimer > 0) return;
    this.slowTimer = 0.15;
    this.updateBuild();
    this.updateQueue();
    this.updateSelection();
  }

  private updateBuild() {
    const w = this.world;
    const P = w.player;
    const ts = w.teams[P];
    let html = '';
    for (const role of BUILDABLE) {
      const def = getDef(ts.faction, role);
      const chk = w.canBuild(P, role);
      const locked = def.tier > (ts.station?.level ?? 0);
      const cls = locked ? 'locked' : chk.ok ? '' : 'disabled';
      html += `<button class="build ${cls}" data-build="${role}" data-tip="unit:${role}">
        ${icon(role)}<span class="nm">${def.name.split(' ')[0]}</span>
        <span class="cost">${locked ? `L${def.tier}` : def.cost}</span></button>`;
    }
    const next = w.nextUpgrade(P);
    const pending = ts.queue.some((q) => q.kind === 'upgrade');
    if (next || pending) {
      const can = next && ts.credits >= next.upgradeCost;
      html += `<button class="build upgrade ${can ? '' : 'disabled'}" data-build="upgrade" data-tip="upgrade">
        <svg class="ico" viewBox="0 0 40 40"><path d="M20 4 L34 20 H25 V36 H15 V20 H6 Z"/></svg>
        <span class="nm">${pending ? 'Upgrading' : `Level ${next!.level}`}</span><span class="cost">${pending ? '…' : next!.upgradeCost}</span></button>`;
    } else {
      html += `<button class="build upgrade disabled" data-tip="maxlevel"><svg class="ico" viewBox="0 0 40 40"><path d="M20 4 L34 20 H25 V36 H15 V20 H6 Z"/></svg><span class="nm">Max level</span><span class="cost">-</span></button>`;
    }
    setHTML($('buildGrid'), html);
  }

  private updateQueue() {
    const ts = this.world.teams[this.world.player];
    const bays = this.world.buildBays(this.world.player);
    $('bays').textContent = bays > 1 ? `${bays} bays` : '';
    const html = ts.queue
      .map((q, i) => {
        const role = q.kind === 'unit' ? q.role : null;
        const pct = i < bays ? (q.progress / q.total) * 100 : 0;
        const ico = role ? icon(role) : '<svg class="ico" viewBox="0 0 40 40"><path d="M20 4 L34 20 H25 V36 H15 V20 H6 Z"/></svg>';
        return `<div class="qi${i < bays ? ' active' : ''}" data-q="${i}" title="Click to cancel (refund)">${ico}<div class="qp" style="height:${pct.toFixed(0)}%"></div></div>`;
      })
      .join('');
    setHTML($('queue'), html || '<span class="empty">Production queue empty</span>');
  }

  private updateSelection() {
    const w = this.world;
    const P = w.player;
    const sel = [...this.ctl.selected].filter((u) => !u.dead);
    const el = $('selection');
    if (!sel.length) {
      setHTML(el, `<div class="sel-empty">
        <span><kbd>LMB</kbd> select</span><span><kbd>RMB</kbd> move / attack</span><span><kbd>F</kbd> attack-move</span><span><kbd>Tab</kbd> hardpoints</span></div>`);
      return;
    }
    // collapse squads into one entry
    const entries: Unit[] = [];
    const seen = new Set<unknown>();
    for (const u of sel) {
      const key = u.squad ?? u;
      if (seen.has(key)) continue;
      seen.add(key);
      entries.push(u);
    }
    let html = '';
    if (entries.length === 1) html = this.singleHTML(entries[0], sel);
    else html = this.multiHTML(entries, sel);
    if (entries[0].team === P) html += this.abilityHTML(sel);
    setHTML(el, html);
  }

  private singleHTML(u: Unit, sel: Unit[]): string {
    const w = this.world;
    const P = w.player;
    const enemy = u.team !== P;
    const squad = u.squad ? sel.filter((m) => m.squad === u.squad) : [u];
    const hull = squad.reduce((a, m) => a + m.hull, 0);
    const maxHull = u.def.hull * squad.length;
    const hullF = hull / maxHull;
    const tone = (f: number) => (f > 0.6 ? 'g' : f > 0.3 ? 'y' : 'r');
    const hit = squad.some((m) => w.time - m.lastDamaged < 0.6);
    const num = (n: number) => Math.round(n).toLocaleString();

    // ---- schematic: real silhouette, shield ring, hardpoints where they sit on the hull
    const sch = getSchematic(this.renderer, u.def);
    const shF = u.maxShields > 0 ? u.shields / u.maxShields : 0;
    const shieldsOff = u.maxShields > 0 && (u.inNebula || u.effects.ionized > 0 || !u.hardpointAlive('shield'));
    const R = (7.5 * 2 * sch.hx) / SCH_W;
    let ov = '';
    if (u.maxShields > 0) {
      const round = sch.wid > sch.len * 0.75;
      let rx = sch.len * 1.12 + R;
      let ry = round ? rx : Math.max(sch.wid * 1.45, rx * 0.32) + R * 0.5;
      // keep the ring inside the frame
      const k = Math.min(1, (sch.hx - R * 0.4) / rx, (sch.hz - R * 0.4) / ry);
      rx *= k;
      ry *= k;
      ov += `<ellipse class="shb" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}"/>
        <ellipse class="shr ${shieldsOff ? 'off' : ''}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" pathLength="100" stroke-dasharray="${(shF * 100).toFixed(1)} 100" style="stroke-width:${(R * 0.32).toFixed(2)}"/>`;
    }
    u.hardpoints.forEach((h, i) => {
      const [fx, fz] = h.def.offset;
      const tgt = !enemy ? false : [...this.ctl.selected].some((s) => s.order.type === 'attack' && s.order.targetId === u.id && s.order.hardpoint === i);
      const name = h.def.name;
      if (!h.alive) {
        const d = R * 0.45;
        ov += `<g class="hpm dead" transform="translate(${fx} ${fz})"><title>${name}: destroyed</title><circle r="${R}"/>
          <path d="M${-d} ${-d}L${d} ${d}M${d} ${-d}L${-d} ${d}" style="stroke-width:${(R * 0.2).toFixed(2)}"/></g>`;
        return;
      }
      const f = h.hp / h.maxHp;
      ov += `<g class="hpm ${tone(f)} ${tgt ? 'tgt' : ''}" transform="translate(${fx} ${fz})"><title>${name}: ${Math.round(f * 100)}%</title>
        <circle class="bg" r="${R}"/><circle class="arc" r="${R}" pathLength="100" stroke-dasharray="${(f * 100).toFixed(1)} 100" transform="rotate(-90)" style="stroke-width:${(R * 0.26).toFixed(2)}"/>
        <text style="font-size:${(R * 1.15).toFixed(2)}px">${HP_LETTER[h.def.kind]}</text></g>`;
    });
    const schematic = `<div class="sch ${hit ? 'hit' : ''}" data-focus="1" title="${u.def.description}${u.role === 'station' && !enemy ? ' Right-click the map to set a rally point.' : ''}">
      <div class="sch-hull ${sch.cls} ${tone(hullF)}"></div>
      <svg viewBox="${-sch.hx} ${-sch.hz} ${2 * sch.hx} ${2 * sch.hz}" preserveAspectRatio="none">${ov}</svg>
      ${u.squad ? `<span class="sch-n">×${squad.length}</span>` : ''}</div>`;

    // ---- shields / hull: bars only, exact values on hover
    let shIcon = '';
    if (u.maxShields > 0) {
      const why = !u.hardpointAlive('shield') ? 'Shield generator destroyed' : u.inNebula ? 'Nebula: shields down' : u.effects.ionized > 0 ? 'Ionized: shields blocked' : u.effects.powerWeapons > 0 ? 'Power diverted to weapons' : '';
      if (why) shIcon = `<span class="mi bad" title="${why}">${GLYPH.noShield}</span>`;
      else if (u.shields < u.maxShields - 0.5) shIcon = `<span class="mi up" title="Recharging">${GLYPH.up}</span>`;
    }
    const meter = (cls: string, f: number, tip: string, glyph: string, extra = '') =>
      `<div class="mt" title="${tip}"><span class="mg">${glyph}</span><div class="mb ${cls}"><i style="width:${(Math.max(0, Math.min(1, f)) * 100).toFixed(1)}%"></i></div>${extra}</div>`;
    const meters =
      (u.maxShields > 0 ? meter(shieldsOff ? 'off' : 's', shF, `Shields ${num(u.shields)} / ${num(u.maxShields)}`, GLYPH.shield, shIcon) : '') +
      meter(tone(hullF), hullF, `Hull ${num(hull)} / ${num(maxHull)}`, GLYPH.hull);

    // ---- what it's doing: one glyph + one object
    let ord = '';
    const o = u.order;
    const foe = (t: Unit) => `<span class="${t.team === P ? '' : 'foe'}">${t.def.name}</span>`;
    if (o.type === 'attack' || (o.type === 'idle' && u.engage && !u.engage.dead)) {
      const t = o.type === 'attack' ? w.get(o.targetId) : u.engage!;
      const hp = o.type === 'attack' && o.hardpoint !== null && t ? t.hardpoints[o.hardpoint] : null;
      if (t) ord = `<div class="ord hot" title="Attacking">${GLYPH.target}${foe(t)}${hp ? `<span class="mut">${hp.def.name.replace(/\s*\(.*\)/, '')}</span>` : ''}</div>`;
    } else if (o.type === 'move') {
      const spd = u.def.speed * u.speedMult();
      const d = Math.hypot(o.x - u.pos.x, o.y - u.pos.y);
      const eta = spd > 0 ? Math.ceil(o.fleet ? Math.max(o.fleet.eta, d / spd) : d / spd) : 0;
      ord = `<div class="ord" title="${o.attackMove ? 'Attack-moving' : 'Moving'}">${o.attackMove ? GLYPH.target : GLYPH.move}<span class="mono">${eta}s</span></div>`;
    } else if (u.role === 'station' && !enemy && w.teams[P].queue.length) {
      const q = w.teams[P].queue;
      const it = q[0];
      const f = it.progress / it.total;
      const what = it.kind === 'unit' ? getDef(u.faction, it.role).name : `Level ${it.level}`;
      ord = `<div class="ord" title="Building ${what}">${it.kind === 'unit' ? icon(it.role) : GLYPH.up}<div class="mb s pr"><i style="width:${(f * 100).toFixed(0)}%"></i></div>${q.length > 1 ? `<span class="mut mono">+${q.length - 1}</span>` : ''}</div>`;
    }

    // ---- matchups as icons: green = good for you, red = bad for you
    const c = COUNTERS[u.role];
    let counters = '';
    if (c) {
      const oppFaction = w.teams[enemy ? P : ((1 - P) as 0 | 1)].faction;
      const ic = (r: Role) => `<span class="ci" title="${getDef(oppFaction, r).name}">${icon(r)}</span>`;
      const good = enemy ? c.weak : c.strong;
      const bad = enemy ? c.strong : c.weak;
      counters = `<div class="ctr"><span class="cg good" title="${enemy ? 'Counter it with' : 'Strong against'}">${GLYPH.up}${good.map(ic).join('')}</span>
        <span class="cg bad" title="${enemy ? 'Dangerous to' : 'Weak against'}">${GLYPH.down}${bad.map(ic).join('')}</span></div>`;
    }

    const tags: string[] = [];
    if (u.effects.tractored > 0) tags.push('<span class="tg bad">Tractored</span>');
    if (u.effects.boost > 0) tags.push('<span class="tg good">Boost</span>');
    if (u.effects.powerWeapons > 0) tags.push('<span class="tg good">Weapons+</span>');
    if (u.effects.powerShields > 0) tags.push('<span class="tg good">Shields+</span>');
    if (u.effects.barrage > 0) tags.push('<span class="tg good">Barrage</span>');

    return `<div class="us ${enemy ? 'enemy' : ''} ${hit ? 'hit' : ''}">${schematic}
      <div class="ui">
        <div class="un"><span class="nm">${u.def.name}</span>${u.role === 'station' ? `<span class="tg">LV ${u.level}</span>` : ''}${tags.join('')}</div>
        <div class="meters">${meters}</div>
        ${ord}
        ${counters}
      </div></div>`;
  }

  private multiHTML(entries: Unit[], sel: Unit[]): string {
    const w = this.world;
    const enemy = entries[0].team !== w.player;
    const byRole = new Map<Role, Unit[]>();
    for (const e of entries) {
      if (!byRole.has(e.role)) byRole.set(e.role, []);
      byRole.get(e.role)!.push(e);
    }
    const tone = (f: number) => (f > 0.6 ? 'g' : f > 0.3 ? 'y' : 'r');
    let html = `<div class="fleet ${enemy ? 'enemy' : ''}"><div class="groups">`;
    for (const [role, list] of byRole) {
      const members = sel.filter((u) => u.role === role);
      const f = members.reduce((a, m) => a + m.hull / m.maxHull, 0) / members.length;
      const hurt = members.some((m) => w.time - m.lastDamaged < 0.6);
      html += `<div class="grp ${hurt ? 'hit' : ''}" data-role="${role}" title="${list[0].def.name}: click to select only these">${icon(role)}<span class="cnt">${list.length}</span>
        <div class="mb ${tone(f)}"><i style="width:${(f * 100).toFixed(0)}%"></i></div></div>`;
    }
    return html + '</div></div>';
  }

  private abilityHTML(sel: Unit[]): string {
    const P = this.world.player;
    const ids = selectionAbilities(sel, P);
    if (!ids.length) return '';
    return '<div class="abilities">' + ids.map((id, i) => {
      const a = ABILITIES[id];
      let ready = 0, total = 0, cd = Infinity, active = 0;
      for (const u of sel) {
        const s = u.abilities.find((x) => x.id === id);
        if (!s) continue;
        total++;
        if (s.cd <= 0) ready++;
        cd = Math.min(cd, s.cd);
        if (id in u.effects && u.effects[id as keyof typeof u.effects] > 0) active++;
      }
      const pct = ready ? 0 : (cd / a.cooldown) * 100;
      const armed = this.ctl.abilityTargeting === id;
      return `<button class="ability ${ready ? '' : 'cooldown'} ${active ? 'active' : ''} ${armed ? 'armed' : ''}" data-ability="${i}" data-tip="ability:${id}">
        <span class="key">${ABILITY_KEYS[i]}</span><span class="an">${a.name}</span>
        ${ready ? '' : `<span class="rdy">${Math.ceil(cd)}s</span>`}
        <div class="cd" style="width:${pct.toFixed(0)}%"></div></button>`;
    }).join('') + '</div>';
  }

  private tipFor(key: string): string {
    const w = this.world;
    const ts = w.teams[w.player];
    if (key.startsWith('unit:')) {
      const role = key.slice(5) as Role;
      const d: UnitDef = getDef(ts.faction, role);
      const m = MATCHUPS[role];
      const chk = w.canBuild(w.player, role);
      const weapons = new Map<string, number>();
      const addW = (k: string) => weapons.set(k, (weapons.get(k) ?? 0) + 1);
      d.weapons.forEach((x) => addW(x.kind));
      d.hardpoints.forEach((h) => h.weapons?.forEach((x) => addW(x.kind)));
      const wNames: Record<string, string> = { laser: 'Laser', fighterLaser: 'Fighter laser', heavyLaser: 'Heavy laser', flak: 'Flak', missile: 'Missile', torpedo: 'Torpedo', ion: 'Ion cannon' };
      const wl = [...weapons].map(([k, n]) => `${n}× ${wNames[k]}`).join(', ');
      return `<div class="tt-title">${d.name}</div><div class="tt-desc">${d.description}</div>
        <div class="tt-grid"><span>Cost</span><b>${d.cost}</b><span>Build time</span><b>${d.buildTime}s</b><span>Fleet points</span><b>${d.pop}</b>
        <span>Hull</span><b>${d.hull}${d.squadSize > 1 ? ` ×${d.squadSize}` : ''}</b><span>Shields</span><b>${d.shields || '-'}</b>
        <span>Speed</span><b>${d.speed.toFixed(0)}</b><span>Range</span><b>${maxWeaponRange(d)}</b>
        ${d.hardpoints.length ? `<span>Hardpoints</span><b>${d.hardpoints.length}</b>` : ''}</div>
        <div class="tt-w">${wl}</div>
        ${m ? `<div class="tt-m"><span class="good">Strong vs:</span> ${m[0]}<br><span class="bad">Weak vs:</span> ${m[1]}</div>` : ''}
        ${d.abilities.length ? `<div class="tt-a">Ability: ${d.abilities.map((a) => ABILITIES[a].name).join(', ')}</div>` : ''}
        ${chk.ok ? '' : `<div class="tt-r">${chk.reason}</div>`}`;
    }
    if (key.startsWith('ability:')) {
      const a = ABILITIES[key.slice(8) as keyof typeof ABILITIES];
      return `<div class="tt-title">${a.name}</div><div class="tt-desc">${a.description}</div><div class="tt-grid"><span>Cooldown</span><b>${a.cooldown}s</b></div>`;
    }
    if (key === 'upgrade') {
      const next = w.nextUpgrade(w.player);
      if (!next) return '<div class="tt-title">Upgrade in progress</div>';
      const unlocks = BUILDABLE.filter((r) => getDef(ts.faction, r).tier === next.level).map((r) => getDef(ts.faction, r).name).join(', ');
      return `<div class="tt-title">Upgrade station to level ${next.level}</div>
        <div class="tt-desc">Unlocks: ${unlocks}. Fleet cap ${STATION_LEVELS[next.level - 2].popCap} → ${next.popCap}. Builds ${next.bays} ships at once. +20% station hull and +20% station firepower.</div>
        <div class="tt-grid"><span>Cost</span><b>${next.upgradeCost}</b><span>Time</span><b>${next.upgradeTime}s</b></div>`;
    }
    if (key === 'maxlevel') return '<div class="tt-title">Station fully upgraded</div>';
    return '';
  }
}
