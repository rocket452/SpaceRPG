import type { ModelType } from '../types';

// Top-down outlines in ship units, nose up. They follow the hulls in game/auroraFleet.ts.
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
};

export const shipOutline = (model?: ModelType): ShipOutline => (model && SHIP_OUTLINES[model]) || MERIDIAN_OUTLINE;
