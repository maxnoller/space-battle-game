import type { Vec2 } from './math';

export interface Circle {
  x: number;
  y: number;
  r: number;
}

export interface MapDef {
  name: string;
  halfWidth: number;
  halfHeight: number;
  stations: { x: number; y: number; heading: number }[];
  nodes: Vec2[];
  asteroids: Circle[];
  nebulae: Circle[];
}

/** Point-symmetric 1v1 map: each side mirrors the other through the origin. */
export const MAP_ORRIN_GAP: MapDef = {
  name: 'Orrin Gap',
  halfWidth: 1350,
  halfHeight: 820,
  stations: [
    { x: -1080, y: 0, heading: 0 },
    { x: 1080, y: 0, heading: Math.PI },
  ],
  nodes: [
    { x: -820, y: 500 },
    { x: 820, y: -500 },
    { x: -320, y: -580 },
    { x: 320, y: 580 },
    { x: 0, y: 0 },
  ],
  asteroids: [
    { x: 0, y: 0, r: 190 },
    { x: -560, y: 260, r: 130 },
    { x: 560, y: -260, r: 130 },
  ],
  nebulae: [
    { x: 420, y: 260, r: 170 },
    { x: -420, y: -260, r: 170 },
  ],
};
