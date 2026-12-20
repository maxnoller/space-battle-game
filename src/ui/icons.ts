import type { Role } from '../sim/defs';

/** 40×40 role glyphs, bow pointing right. */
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

/** What each role beats and what beats it (the rock-paper-scissors from the how-to screen). */
export const COUNTERS: Partial<Record<Role, { strong: Role[]; weak: Role[] }>> = {
  interceptor: { strong: ['bomber', 'interceptor'], weak: ['corvette'] },
  bomber: { strong: ['frigate', 'cruiser', 'battleship', 'station'], weak: ['interceptor', 'corvette'] },
  corvette: { strong: ['interceptor', 'bomber'], weak: ['frigate'] },
  frigate: { strong: ['corvette'], weak: ['bomber', 'cruiser', 'battleship'] },
  cruiser: { strong: ['frigate', 'corvette'], weak: ['bomber'] },
  battleship: { strong: ['cruiser', 'battleship', 'frigate'], weak: ['bomber'] },
  station: { strong: ['interceptor', 'corvette'], weak: ['bomber'] },
};
