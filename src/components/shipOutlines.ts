import type { ModelType } from '../types';

// Top-down outlines in ship units, nose up. They follow the hulls in game/auroraFleet.ts and
// game/raid/view/crewModels.ts.
export interface ShipOutline {
  hull: string;
  wing: string;
  pod: { x: number; r: number; front: number; length: number };
  star?: boolean;
}
const MERIDIAN_OUTLINE: ShipOutline = {
  hull: 'M0 -5.3 L.8 -3.9 L1.45 -1.9 L1.6 .2 L1.2 2.3 L.55 3.9 L0 4.6 L-.55 3.9 L-1.2 2.3 L-1.6 .2 L-1.45 -1.9 L-.8 -3.9 Z',
  wing: '1.2,-.4 2.3,-1 3.2,-1.9 3.2,-.2 2.2,1 1,2.3',
  pod: { x: 3.15, r: 0.42, front: -1.9, length: 4.7 },
};
const SHIP_OUTLINES: Partial<Record<ModelType, ShipOutline>> = {
  interceptor: {
    hull: 'M0 -4 L.42 -3.1 L.98 -1.6 L1.18 -.2 L.88 .9 L0 1.5 L-.88 .9 L-1.18 -.2 L-.98 -1.6 L-.42 -3.1 Z',
    wing: '.75,-1.2 1.65,.2 2.4,1.4 2.3,2.6 1.5,1.9 .7,1.4',
    pod: { x: 2.32, r: 0.25, front: 1, length: 2.7 },
  },
  support: {
    hull: 'M0 -3.7 C1.5 -3.4 2.5 -1.6 2.5 -.1 C2.5 1.4 1.5 3.2 0 3.5 C-1.5 3.2 -2.5 1.4 -2.5 -.1 C-2.5 -1.6 -1.5 -3.4 0 -3.7 Z M0 -2.9 C-.9 -2.6 -1.5 -1.3 -1.5 -.1 C-1.5 1.1 -.9 2.4 0 2.7 C.9 2.4 1.5 1.1 1.5 -.1 C1.5 -1.3 .9 -2.6 0 -2.9 Z',
    wing: '1.5,.9 2.2,1.7 1.9,2.9 1,2.5',
    pod: { x: 2.15, r: 0.3, front: 1.2, length: 2.5 },
    star: true,
  },
  magpie: {
    hull: 'M0 -4 L.34 -3.1 L.82 -1.5 L.95 .1 L.62 1.6 L0 2.4 L-.62 1.6 L-.95 .1 L-.82 -1.5 L-.34 -3.1 Z M.3 -2.4 L.9 -3.2 L1.15 -4.2 L.55 -4.9 L.8 -4 L.3 -2.9 Z M-.3 -2.4 L-.9 -3.2 L-1.15 -4.2 L-.55 -4.9 L-.8 -4 L-.3 -2.9 Z',
    wing: '.7,-1.4 2.1,-.7 3.9,1.2 5.1,3.4 4.8,3.7 3.4,2.2 3.3,3.6 1.8,2.2 .7,1.5',
    pod: { x: 1.12, r: 0.4, front: 0.7, length: 3.5 },
  },
  harrow: {
    hull: 'M0 .5 L.95 1 L1.42 2.2 L1.25 3.6 L.7 4.5 L0 4.7 L-.7 4.5 L-1.25 3.6 L-1.42 2.2 L-.95 1 Z M.5 1.3 L.45 -5.4 L.62 -6.1 L.8 -5.4 L1.1 1.3 Z M-.5 1.3 L-.45 -5.4 L-.62 -6.1 L-.8 -5.4 L-1.1 1.3 Z',
    wing: '.9,1.3 2,1.2 2.9,.5 3.1,.9 2.2,1.8 2,3 2.9,4 2.6,4.4 1.7,3.6 .9,3.3',
    pod: { x: 0.82, r: 0.36, front: 3.1, length: 2.5 },
  },
  rampart: {
    hull: 'M0 -1.5 L1.2 -1 L2 .2 L2.15 1.7 L1.65 3.1 L.8 3.9 L-.8 3.9 L-1.65 3.1 L-2.15 1.7 L-2 .2 L-1.2 -1 Z',
    wing: '0,-3.2 1.9,-2.8 3.6,-1.4 4.2,-1.9 2.3,-3.6 0,-4.1',
    pod: { x: 2.53, r: 0.42, front: 0.8, length: 3.7 },
  },
  kestrel: {
    hull: 'M0 -5 L1.3 -2 L1.65 1 L.85 3.5 L-.85 3.5 L-1.65 1 L-1.3 -2 Z',
    wing: '1,-2 2.4,-1.6 3.45,.3 3,2.4 1,1.8',
    pod: { x: 1.68, r: 0.54, front: 0.25, length: 4.2 },
  },
  corona: {
    hull: 'M0 -4.2 L.4 -2.4 L.6 -.4 L.48 1.7 L.25 2.7 L-.25 2.7 L-.48 1.7 L-.6 -.4 L-.4 -2.4 Z',
    wing: '.5,-.4 1.7,.9 2.7,1.8 1.7,1.7 .45,1.7',
    pod: { x: 1.8, r: 0.24, front: 0.6, length: 1.4 },
  },
  halberd: {
    hull: 'M0 -5 L.4 -4.9 L.75 -3.7 L1.25 -1.6 L1.35 1.2 L.9 3.4 L0 3.9 L-.9 3.4 L-1.35 1.2 L-1.25 -1.6 L-.75 -3.7 L-.4 -4.9 Z',
    wing: '.9,-.8 2.5,1.2 2.5,3.2 .9,2.6',
    pod: { x: 2.6, r: 0.46, front: 0.6, length: 4 },
  },
  osprey: {
    hull: 'M0 -5 L1.1 -2 L1.4 1 L.6 4 L-.6 4 L-1.4 1 L-1.1 -2 Z',
    wing: '.7,-2 2,-3.6 3,-3 3.2,3 1.6,4 .7,2',
    pod: { x: 2.25, r: 0.55, front: -3.9, length: 8.5 },
  },
  mason: {
    hull: 'M0 -1.5 L.9 -1 L1.5 0 L1.6 1.3 L1.25 2.6 L.6 3.3 L-.6 3.3 L-1.25 2.6 L-1.6 1.3 L-1.5 0 L-.9 -1 Z M-.6 -3 A.6 .6 0 1 1 .6 -3 A.6 .6 0 1 1 -.6 -3 Z',
    wing: '1,2.6 2.1,2 3.2,.6 3.25,-.8 2.9,-2.3 2,-3.7 1,-4.2 1.6,-3.2 2.2,-1.9 2.2,-.2 1.7,1.1',
    pod: { x: 2.4, r: 0.38, front: 0.9, length: 3.4 },
  },
  raid_bulwark: {
    hull: 'M0 -3.3 L1.15 -2.7 L1.95 -1.1 L1.95 1 L1.1 2.7 L0 3.1 L-1.1 2.7 L-1.95 1 L-1.95 -1.1 L-1.15 -2.7 Z M-2.9 -4.2 Q0 -6 2.9 -4.2 L2.6 -3.7 Q0 -5.3 -2.6 -3.7 Z',
    wing: '4.1,-2.2 4.7,-1 4.8,0 4.7,1 4.1,2.2 3.8,2 4.3,0 3.8,-2',
    pod: { x: 3.15, r: 0.46, front: 1.9, length: 3.1 },
  },
  raid_vesper: {
    hull: 'M1.7 -3 A3.6 3.6 0 1 1 -1.7 -3 L-1.4 -2.2 A2.7 2.7 0 1 0 1.4 -2.2 Z M1 0 A1 1 0 1 1 -1 0 A1 1 0 1 1 1 0 Z',
    wing: '1.4,3.2 2.4,3.8 2.9,5.2 2.1,4.6 1.2,3.7',
    pod: { x: 0.85, r: 0.3, front: 3.5, length: 1.7 },
  },
  raid_javelin: {
    hull: 'M0 -1.6 L.62 -1.6 L.98 -.2 L1.05 1.9 L.6 3.3 L-.6 3.3 L-1.05 1.9 L-.98 -.2 L-.62 -1.6 Z M.3 -1.5 L.42 -5.6 L.62 -4 L.75 -1.5 Z M-.3 -1.5 L-.42 -5.6 L-.62 -4 L-.75 -1.5 Z',
    wing: '.9,.2 2.2,-.1 3.3,-1.2 3.9,-2.6 3.8,-1.5 3.2,.4 2.1,1.8 .9,2.7',
    pod: { x: 1.5, r: 0.3, front: 1.5, length: 2.7 },
  },
};

export const shipOutline = (model?: ModelType): ShipOutline => (model && SHIP_OUTLINES[model]) || MERIDIAN_OUTLINE;
