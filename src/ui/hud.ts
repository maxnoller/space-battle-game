import { ABILITIES, BUILDABLE, STATION_LEVELS, getDef, maxWeaponRange, type Role, type UnitDef } from '../sim/defs';
import type { Unit } from '../sim/unit';
import type { World } from '../sim/world';
import { ABILITY_KEYS, selectionAbilities, type Controls } from '../input/controls';
import type { Sfx } from '../audio';
import type { CameraController } from '../input/camera';
import { on } from '../input/lifecycle';

export const ICONS: Record<Role, string> = {
  interceptor: 'M34 20 L14 14 L8 5 L5 5 L9 16 L5 20 L9 24 L5 35 L8 35 L14 26 Z',
  bomber: 'M33 20 L21 15 L15 5 L8 5 L10 15 L5 20 L10 25 L8 35 L15 35 L21 25 Z',
  corvette: 'M37 20 L27 16 L8 15 L6 12 L3 12 L3 28 L6 28 L8 25 L27 24 Z',
  frigate: 'M37 20 L29 14 L7 13 L3 16 L3 24 L7 27 L29 26 Z M10 17 h6 v6 h-6 Z',
  cruiser: 'M38 20 L31 13 L24 11 L5 11 L2 15 L2 25 L5 29 L24 29 L31 27 Z M8 16 h7 v8 h-7 Z',
  battleship: 'M39 20 L33 11 L26 8 L5 8 L1 13 L1 27 L5 32 L26 32 L33 29 Z M6 15 h9 v10 h-9 Z M20 17 h6 v6 h-6 Z',
  station: 'M20 4 A16 16 0 1 0 20.01 4 Z M20 11 A9 9 0 1 1 19.99 11 Z',
  mine: 'M20 6 L32 13 L32 27 L20 34 L8 27 L8 13 Z',
};

const MATCHUPS: Record<string, [string, string]> = {
  interceptor: ['Bombers, fighters', 'Corvettes, flak'],
  bomber: ['Frigates, capitals, stations', 'Interceptors, corvettes'],
  corvette: ['Fighters, bombers', 'Frigates'],
  frigate: ['Corvettes', 'Bombers, capitals'],
  cruiser: ['Frigates, corvettes', 'Bombers'],
  battleship: ['Capitals, frigates', 'Bomber swarms'],
};

function icon(role: Role, cls = ''): string {
  return `<svg class="ico ${cls}" viewBox="0 0 40 40"><path d="${ICONS[role]}" fill-rule="evenodd"/></svg>`;
}

function bar(f: number, cls: string): string {
  return `<div class="bar ${cls}"><i style="width:${Math.max(0, Math.min(100, f * 100)).toFixed(1)}%"></i></div>`;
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
        <div class="hint-title">No ships selected</div>
        <div>Left-click or drag to select. Right-click to move or attack.</div>
        <div>Hover an enemy capital ship, then right-click one of its <b>hardpoints</b> to target it.</div>
        <div><kbd>Tab</kbd> show all hardpoints &nbsp; <kbd>F</kbd> attack-move &nbsp; <kbd>H</kbd> stop</div></div>`);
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
    const P = this.world.player;
    const enemy = u.team !== P;
    const squad = u.squad ? sel.filter((m) => m.squad === u.squad) : [u];
    const hull = squad.reduce((a, m) => a + m.hull, 0);
    const maxHull = u.def.hull * squad.length;
    const status: string[] = [];
    if (u.inNebula) status.push('<span class="chip bad">In nebula: shields down</span>');
    if (u.inAsteroids && !u.threadsAsteroids) status.push('<span class="chip bad">Asteroid impacts</span>');
    if (u.inAsteroids && u.threadsAsteroids) status.push('<span class="chip good">Asteroid cover</span>');
    if (u.effects.tractored > 0) status.push('<span class="chip bad">Tractor locked</span>');
    if (u.effects.ionized > 0) status.push('<span class="chip bad">Ionized</span>');
    if (u.hasHardpoints && !u.hardpointAlive('engine')) status.push('<span class="chip bad">Engines disabled</span>');
    if (u.hasHardpoints && !u.hardpointAlive('shield')) status.push('<span class="chip bad">Shield generator lost</span>');
    if (u.effects.boost > 0) status.push('<span class="chip good">Engine boost</span>');
    if (u.effects.powerWeapons > 0) status.push('<span class="chip good">Power to weapons</span>');
    if (u.effects.powerShields > 0) status.push('<span class="chip good">Power to shields</span>');
    if (u.effects.barrage > 0) status.push('<span class="chip good">Torpedo barrage</span>');
    if (u.role === 'station') status.push(`<span class="chip">Level ${u.level}</span><span class="chip">Right-click: set rally point</span>`);
    let hp = '';
    if (u.hasHardpoints) {
      hp = '<div class="hps">' + u.hardpoints.map((h) => {
        const f = h.hp / h.maxHp;
        return `<div class="hp ${h.alive ? '' : 'dead'}" title="${h.def.name}"><span class="k k-${h.def.kind}">${h.def.kind[0].toUpperCase()}</span><span class="n">${h.def.name.replace(/\s*\(.*\)/, '')}</span>${bar(f, f > 0.6 ? 'g' : f > 0.3 ? 'y' : 'r')}</div>`;
      }).join('') + '</div>';
    }
    return `<div class="single ${enemy ? 'enemy' : ''}">
      <div class="head" data-focus="1">${icon(u.role, 'big')}<div><div class="name">${enemy ? 'Enemy ' : ''}${u.def.name}${u.squad ? ` <small>×${squad.length}</small>` : ''}</div>
      <div class="desc">${u.def.description}</div></div></div>
      <div class="bars">
        ${u.maxShields > 0 ? `<label>Shields <b>${Math.ceil(u.shields)} / ${u.maxShields}</b></label>${bar(u.shields / u.maxShields, 's')}` : ''}
        <label>Hull <b>${Math.ceil(hull)} / ${Math.round(maxHull)}</b></label>${bar(hull / maxHull, hull / maxHull > 0.6 ? 'g' : hull / maxHull > 0.3 ? 'y' : 'r')}
      </div>
      <div class="chips">${status.join('')}</div>${hp}</div>`;
  }

  private multiHTML(entries: Unit[], sel: Unit[]): string {
    const byRole = new Map<Role, Unit[]>();
    for (const e of entries) {
      if (!byRole.has(e.role)) byRole.set(e.role, []);
      byRole.get(e.role)!.push(e);
    }
    let html = `<div class="multi"><div class="mtitle">${entries.length} selected</div><div class="groups">`;
    for (const [role, list] of byRole) {
      const members = sel.filter((u) => u.role === role);
      const f = members.reduce((a, m) => a + m.hull / m.maxHull, 0) / members.length;
      html += `<div class="grp" data-role="${role}" title="Click to select only these">${icon(role)}<span class="cnt">${list.length}</span>${bar(f, f > 0.6 ? 'g' : f > 0.3 ? 'y' : 'r')}</div>`;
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
        ${ready ? `<span class="rdy">${ready}/${total}</span>` : `<span class="rdy">${Math.ceil(cd)}s</span>`}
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
