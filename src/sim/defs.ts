// Static game data: weapons, hardpoints, units, abilities and faction tuning.

export type FactionId = 'covenant' | 'khar';
export type Team = 0 | 1;
export type UnitClass = 'fighter' | 'bomber' | 'corvette' | 'frigate' | 'capital' | 'structure';
export type Role =
  | 'interceptor'
  | 'bomber'
  | 'corvette'
  | 'frigate'
  | 'cruiser'
  | 'battleship'
  | 'station'
  | 'mine';
export type WeaponKind = 'laser' | 'fighterLaser' | 'heavyLaser' | 'flak' | 'missile' | 'torpedo' | 'ion';
export type HardpointKind = 'weapon' | 'shield' | 'engine' | 'hangar';
export type AbilityId = 'boost' | 'barrage' | 'powerWeapons' | 'powerShields' | 'tractor' | 'ionPulse';

export interface WeaponDef {
  kind: WeaponKind;
  damage: number;
  cooldown: number;
  range: number;
  /** Projectile speed (units/s). */
  speed: number;
  accuracy: number;
  /** 0 = can't follow evasive targets at all, 1 = ignores evasion. */
  tracking: number;
  /** Classes this weapon will engage, in priority order. */
  targets: readonly UnitClass[];
  /** Fixed forward weapon: must be facing the target within this half-angle (radians). */
  arc?: number;
  /** Area damage radius. */
  splash?: number;
  /** Fraction of damage that skips shields. */
  shieldPierce?: number;
  /** Multiplier against shields (ion). */
  shieldMult?: number;
  /** Multiplier against hull/hardpoints (ion). */
  hullMult?: number;
  homing?: boolean;
  /** Local mount offset (forward, lateral) for weapons not on hardpoints. */
  mount?: [number, number];
}

export interface HardpointDef {
  name: string;
  kind: HardpointKind;
  hp: number;
  offset: [number, number];
  weapons?: WeaponDef[];
}

export interface HangarDef {
  role: Role;
  maxSquads: number;
  interval: number;
}

export interface UnitDef {
  role: Role;
  faction: FactionId;
  name: string;
  cls: UnitClass;
  description: string;
  cost: number;
  buildTime: number;
  pop: number;
  tier: number;
  hull: number;
  shields: number;
  shieldRegen: number;
  speed: number;
  turnRate: number;
  accel: number;
  radius: number;
  length: number;
  sensor: number;
  evasion: number;
  squadSize: number;
  weapons: WeaponDef[];
  hardpoints: HardpointDef[];
  hangar?: HangarDef;
  abilities: AbilityId[];
  /** Auto-engage enemies within this distance when idle (0 = hold position). */
  engageRadius: number;
  /** Altitude band for visual variety. */
  altitude: number;
}

export interface AbilityDef {
  id: AbilityId;
  name: string;
  description: string;
  duration: number;
  cooldown: number;
  targeted?: boolean;
  range?: number;
  radius?: number;
}

export const ABILITIES: Record<AbilityId, AbilityDef> = {
  boost: { id: 'boost', name: 'Engine Boost', description: '+80% speed for 8s.', duration: 8, cooldown: 30 },
  barrage: { id: 'barrage', name: 'Torpedo Barrage', description: 'Torpedoes reload 3x faster for 6s.', duration: 6, cooldown: 40 },
  powerWeapons: { id: 'powerWeapons', name: 'Power to Weapons', description: '+50% damage for 12s. Shields stop regenerating.', duration: 12, cooldown: 45 },
  powerShields: { id: 'powerShields', name: 'Power to Shields', description: 'Shield regeneration x4 for 12s.', duration: 12, cooldown: 45 },
  tractor: { id: 'tractor', name: 'Tractor Lock', description: 'Hold a non-capital target in place for 8s.', duration: 8, cooldown: 50, targeted: true, range: 320 },
  ionPulse: { id: 'ionPulse', name: 'Ion Pulse', description: 'Strip shields of all enemies within 350 and block regen for 8s.', duration: 8, cooldown: 60, radius: 350 },
};

// ---------- Weapons ----------
const SMALL: UnitClass[] = ['fighter', 'bomber'];
const ALL: UnitClass[] = ['fighter', 'bomber', 'corvette', 'frigate', 'capital', 'structure'];
const BIG_FIRST: UnitClass[] = ['capital', 'frigate', 'structure', 'corvette', 'bomber', 'fighter'];
const NO_FIGHTERS: UnitClass[] = ['capital', 'frigate', 'structure', 'corvette'];

const W = {
  laser: (): WeaponDef => ({ kind: 'laser', damage: 12, cooldown: 1.1, range: 260, speed: 650, accuracy: 0.85, tracking: 0.5, targets: ALL }),
  fighterLaser: (): WeaponDef => ({ kind: 'fighterLaser', damage: 4, cooldown: 0.45, range: 110, speed: 600, accuracy: 0.65, tracking: 0.85, targets: ALL, arc: 0.6 }),
  heavyLaser: (): WeaponDef => ({ kind: 'heavyLaser', damage: 58, cooldown: 3.2, range: 420, speed: 460, accuracy: 0.9, tracking: 0.0, targets: BIG_FIRST }),
  flak: (): WeaponDef => ({ kind: 'flak', damage: 9, cooldown: 0.7, range: 220, speed: 520, accuracy: 0.8, tracking: 1, targets: SMALL, splash: 16 }),
  missile: (): WeaponDef => ({ kind: 'missile', damage: 34, cooldown: 4, range: 380, speed: 210, accuracy: 0.9, tracking: 0.8, targets: ['corvette', 'frigate', 'bomber', 'capital', 'structure', 'fighter'], shieldPierce: 0.5, homing: true }),
  torpedo: (): WeaponDef => ({ kind: 'torpedo', damage: 55, cooldown: 6, range: 150, speed: 170, accuracy: 0.95, tracking: 0.2, targets: NO_FIGHTERS, shieldPierce: 1, homing: true, arc: 0.9 }),
  ion: (): WeaponDef => ({ kind: 'ion', damage: 55, cooldown: 4, range: 400, speed: 380, accuracy: 0.9, tracking: 0.2, targets: BIG_FIRST, shieldMult: 3, hullMult: 0.15 }),
};

function mount(w: WeaponDef, fx: number, fz: number): WeaponDef {
  return { ...w, mount: [fx, fz] };
}

function hp(name: string, kind: HardpointKind, hpVal: number, fx: number, fz: number, weapons?: WeaponDef[]): HardpointDef {
  return { name, kind, hp: hpVal, offset: [fx, fz], weapons };
}

// ---------- Base (faction-neutral) unit templates ----------
type Base = Omit<UnitDef, 'faction' | 'name' | 'description'>;

const BASE: Record<Role, Base> = {
  interceptor: {
    role: 'interceptor', cls: 'fighter', cost: 250, buildTime: 8, pop: 1, tier: 1,
    hull: 40, shields: 0, shieldRegen: 0, speed: 95, turnRate: 3.6, accel: 120, radius: 3, length: 4,
    sensor: 300, evasion: 0.75, squadSize: 5, weapons: [W.fighterLaser()], hardpoints: [],
    abilities: ['boost'], engageRadius: 380, altitude: 14,
  },
  bomber: {
    role: 'bomber', cls: 'bomber', cost: 350, buildTime: 10, pop: 1, tier: 1,
    hull: 70, shields: 0, shieldRegen: 0, speed: 62, turnRate: 2.4, accel: 70, radius: 3.5, length: 5,
    sensor: 260, evasion: 0.55, squadSize: 4,
    weapons: [W.torpedo(), { ...W.fighterLaser(), damage: 2.5 }], hardpoints: [],
    abilities: ['barrage'], engageRadius: 360, altitude: 10,
  },
  corvette: {
    role: 'corvette', cls: 'corvette', cost: 500, buildTime: 12, pop: 2, tier: 1,
    hull: 600, shields: 200, shieldRegen: 8, speed: 55, turnRate: 1.4, accel: 30, radius: 8, length: 16,
    sensor: 340, evasion: 0.3, squadSize: 1,
    weapons: [mount(W.laser(), 4, -2), mount(W.laser(), 4, 2), mount(W.flak(), -2, 0), mount(W.flak(), 2, 0)],
    hardpoints: [], abilities: ['boost'], engageRadius: 300, altitude: 4,
  },
  frigate: {
    role: 'frigate', cls: 'frigate', cost: 1000, buildTime: 18, pop: 3, tier: 2,
    hull: 1600, shields: 800, shieldRegen: 15, speed: 32, turnRate: 0.6, accel: 12, radius: 16, length: 34,
    sensor: 400, evasion: 0.05, squadSize: 1, weapons: [],
    hardpoints: [
      hp('Laser Battery (Port)', 'weapon', 350, 8, -5, [W.laser(), W.laser()]),
      hp('Laser Battery (Starboard)', 'weapon', 350, 8, 5, [W.laser(), W.laser()]),
      hp('Missile Rack', 'weapon', 300, -1, 0, [W.missile(), W.missile()]),
      hp('Shield Generator', 'shield', 300, -7, 0),
      hp('Engines', 'engine', 400, -15, 0),
    ],
    abilities: ['powerWeapons'], engageRadius: 0, altitude: 0,
  },
  cruiser: {
    role: 'cruiser', cls: 'capital', cost: 2400, buildTime: 30, pop: 5, tier: 3,
    hull: 4500, shields: 2400, shieldRegen: 30, speed: 20, turnRate: 0.3, accel: 6, radius: 32, length: 70,
    sensor: 480, evasion: 0, squadSize: 1, weapons: [],
    hardpoints: [
      hp('Heavy Battery (Port)', 'weapon', 700, 12, -9, [W.heavyLaser(), W.heavyLaser()]),
      hp('Heavy Battery (Starboard)', 'weapon', 700, 12, 9, [W.heavyLaser(), W.heavyLaser()]),
      hp('Laser Battery (Fore)', 'weapon', 500, 28, 0, [W.laser(), W.laser(), W.laser()]),
      hp('Laser Battery (Aft)', 'weapon', 500, -12, 0, [W.laser(), W.laser(), W.flak()]),
      hp('Hangar', 'hangar', 700, 0, 0),
      hp('Shield Generator', 'shield', 600, -20, 0),
      hp('Engines', 'engine', 800, -33, 0),
    ],
    hangar: { role: 'interceptor', maxSquads: 1, interval: 40 },
    abilities: ['tractor', 'powerShields'], engageRadius: 0, altitude: -4,
  },
  battleship: {
    role: 'battleship', cls: 'capital', cost: 4500, buildTime: 45, pop: 8, tier: 3,
    hull: 9000, shields: 4500, shieldRegen: 45, speed: 14, turnRate: 0.18, accel: 4, radius: 50, length: 110,
    sensor: 520, evasion: 0, squadSize: 1, weapons: [],
    hardpoints: [
      hp('Heavy Battery I', 'weapon', 900, 30, -12, [W.heavyLaser(), W.heavyLaser()]),
      hp('Heavy Battery II', 'weapon', 900, 30, 12, [W.heavyLaser(), W.heavyLaser()]),
      hp('Heavy Battery III', 'weapon', 900, 0, -16, [W.heavyLaser(), W.heavyLaser()]),
      hp('Heavy Battery IV', 'weapon', 900, 0, 16, [W.heavyLaser(), W.heavyLaser()]),
      hp('Ion Cannon', 'weapon', 800, 48, 0, [W.ion()]),
      hp('Flak Battery (Port)', 'weapon', 600, -22, -14, [W.flak(), W.flak(), W.laser()]),
      hp('Flak Battery (Starboard)', 'weapon', 600, -22, 14, [W.flak(), W.flak(), W.laser()]),
      hp('Hangar', 'hangar', 900, 12, 0),
      hp('Shield Generator', 'shield', 900, -30, 0),
      hp('Engines (Port)', 'engine', 800, -52, -10),
      hp('Engines (Starboard)', 'engine', 800, -52, 10),
    ],
    hangar: { role: 'interceptor', maxSquads: 2, interval: 45 },
    abilities: ['ionPulse'], engageRadius: 0, altitude: -10,
  },
  station: {
    role: 'station', cls: 'structure', cost: 0, buildTime: 0, pop: 0, tier: 0,
    hull: 12000, shields: 5000, shieldRegen: 40, speed: 0, turnRate: 0.03, accel: 0, radius: 60, length: 120,
    sensor: 650, evasion: 0, squadSize: 1, weapons: [],
    hardpoints: [
      hp('Heavy Battery (North)', 'weapon', 1100, 44, 0, [W.heavyLaser(), W.heavyLaser()]),
      hp('Heavy Battery (South)', 'weapon', 1100, -44, 0, [W.heavyLaser(), W.heavyLaser()]),
      hp('Laser Battery (East)', 'weapon', 900, 0, 44, [W.laser(), W.laser(), W.laser()]),
      hp('Laser Battery (West)', 'weapon', 900, 0, -44, [W.laser(), W.laser(), W.laser()]),
      hp('Flak Array I', 'weapon', 700, 30, 30, [W.flak(), W.flak()]),
      hp('Flak Array II', 'weapon', 700, -30, -30, [W.flak(), W.flak()]),
      hp('Shield Generator', 'shield', 1400, 0, 0),
      hp('Hangar I', 'hangar', 1000, 30, -30),
      hp('Hangar II', 'hangar', 1000, -30, 30),
    ],
    hangar: { role: 'interceptor', maxSquads: 2, interval: 50 },
    abilities: [], engageRadius: 0, altitude: -6,
  },
  mine: {
    role: 'mine', cls: 'structure', cost: 0, buildTime: 0, pop: 0, tier: 0,
    hull: 1500, shields: 0, shieldRegen: 0, speed: 0, turnRate: 0, accel: 0, radius: 14, length: 26,
    sensor: 250, evasion: 0, squadSize: 1, weapons: [], hardpoints: [], abilities: [], engageRadius: 0, altitude: 0,
  },
};

interface FactionInfo {
  id: FactionId;
  name: string;
  adjective: string;
  description: string;
  hullMult: number;
  shieldMult: number;
  damageMult: number;
  speedMult: number;
  names: Record<Role, [string, string]>;
}

export const FACTIONS: Record<FactionId, FactionInfo> = {
  covenant: {
    id: 'covenant', name: 'Solar Covenant', adjective: 'Covenant',
    description: 'Disciplined naval fleet. Strong shields, steady lines.',
    hullMult: 0.9, shieldMult: 1.2, damageMult: 1, speedMult: 1,
    names: {
      interceptor: ['Lance Interceptors', 'Fast space-superiority fighters. Hunt bombers and other fighters.'],
      bomber: ['Hammer Bombers', 'Torpedo bombers. Torpedoes ignore shields. Vulnerable to fighters.'],
      corvette: ['Sentinel Corvette', 'Fast escort with flak and lasers. Shreds fighter squadrons.'],
      frigate: ['Bastion Frigate', 'Line frigate with laser batteries and missiles. Hunts corvettes.'],
      cruiser: ['Aegis Cruiser', 'Capital ship with heavy batteries, a hangar and a tractor projector.'],
      battleship: ['Sovereign Battleship', 'Fleet flagship. Massive firepower and an ion pulse emitter.'],
      station: ['Citadel Station', 'Orbital command station. Builds the fleet. Lose it and you lose.'],
      mine: ['Extractor Platform', 'Mining platform. +6 credits/s.'],
    },
  },
  khar: {
    id: 'khar', name: 'Khar Ascendancy', adjective: 'Khar',
    description: 'Predatory raiders. Tough hulls, harder hits, faster ships.',
    hullMult: 1.15, shieldMult: 0.85, damageMult: 1.05, speedMult: 1.05,
    names: {
      interceptor: ['Razorwing Interceptors', 'Fast space-superiority fighters. Hunt bombers and other fighters.'],
      bomber: ['Talon Bombers', 'Torpedo bombers. Torpedoes ignore shields. Vulnerable to fighters.'],
      corvette: ['Viper Corvette', 'Fast escort with flak and lasers. Shreds fighter squadrons.'],
      frigate: ['Scourge Frigate', 'Raider frigate with laser batteries and missiles. Hunts corvettes.'],
      cruiser: ['Dread Cruiser', 'Capital ship with heavy batteries, a hangar and a tractor projector.'],
      battleship: ['Leviathan Battleship', 'Fleet flagship. Massive firepower and an ion pulse emitter.'],
      station: ['Spire Station', 'Orbital war spire. Builds the fleet. Lose it and you lose.'],
      mine: ['Extractor Platform', 'Mining platform. +6 credits/s.'],
    },
  },
};

const cache = new Map<string, UnitDef>();

function scaleWeapon(w: WeaponDef, dmg: number): WeaponDef {
  return { ...w, damage: w.damage * dmg };
}

export function getDef(faction: FactionId, role: Role): UnitDef {
  const key = faction + ':' + role;
  const hit = cache.get(key);
  if (hit) return hit;
  const f = FACTIONS[faction];
  const b = BASE[role];
  const def: UnitDef = {
    ...b,
    faction,
    name: f.names[role][0],
    description: f.names[role][1],
    hull: Math.round(b.hull * f.hullMult),
    shields: Math.round(b.shields * f.shieldMult),
    shieldRegen: b.shieldRegen * f.shieldMult,
    speed: b.speed * f.speedMult,
    weapons: b.weapons.map((w) => scaleWeapon(w, f.damageMult)),
    hardpoints: b.hardpoints.map((h) => ({
      ...h,
      hp: Math.round(h.hp * f.hullMult),
      weapons: h.weapons?.map((w) => scaleWeapon(w, f.damageMult)),
    })),
  };
  cache.set(key, def);
  return def;
}

export const BUILDABLE: Role[] = ['interceptor', 'bomber', 'corvette', 'frigate', 'cruiser', 'battleship'];

/** bays: how many queue items the station works on at once */
export const STATION_LEVELS = [
  { level: 1, popCap: 25, bays: 1, upgradeCost: 0, upgradeTime: 0 },
  { level: 2, popCap: 35, bays: 2, upgradeCost: 1500, upgradeTime: 25 },
  { level: 3, popCap: 50, bays: 3, upgradeCost: 3000, upgradeTime: 35 },
];

/** Toggle unfinished systems. Mining nodes/platforms are switched off for now. */
export const FEATURES = {
  mining: false,
};

export const ECONOMY = {
  startCredits: 2500,
  // without mining the station is the only income, so it pays more
  baseIncome: FEATURES.mining ? 10 : 16,
  mineIncome: 6,
  captureTime: 8,
  captureRadius: 70,
  maxQueue: 8,
};

export function maxWeaponRange(def: UnitDef): number {
  let r = 0;
  for (const w of def.weapons) r = Math.max(r, w.range);
  for (const h of def.hardpoints) for (const w of h.weapons ?? []) r = Math.max(r, w.range);
  return r;
}

export function minWeaponRange(def: UnitDef): number {
  let r = Infinity;
  for (const w of def.weapons) r = Math.min(r, w.range);
  for (const h of def.hardpoints) for (const w of h.weapons ?? []) r = Math.min(r, w.range);
  return r === Infinity ? 0 : r;
}
