/** The player's shield diversion in Haven Reach and the raids: strength flows from three sides to the fourth. */
import type { ShieldArcKey, ShieldArcs } from '../types';

const SIDES: ShieldArcKey[] = ['front', 'port', 'back', 'starboard'];
/** At most this share of what another side has is taken. */
const GIVE = 0.5;
/** Seconds to fill an empty side. */
const TIME = 2;

export const DIVERT_KEYS: Record<string, ShieldArcKey> = { ArrowUp: 'front', ArrowDown: 'back', ArrowLeft: 'port', ArrowRight: 'starboard' };

export interface ShieldFlow {
  to: ShieldArcKey;
  /** Strength still to be moved, and how much per second. */
  left: number;
  rate: number;
  /** Which part of it each side gives. */
  from: [ShieldArcKey, number][];
}

/** Null if that side is full or the others have nothing to give. */
export function startFlow(shields: ShieldArcs, to: ShieldArcKey): ShieldFlow | null {
  const { current, max } = shields[to];
  const givers = SIDES.filter((side) => side !== to && shields[side].current > 0);
  const spare = givers.reduce((sum, side) => sum + shields[side].current * GIVE, 0);
  const left = Math.min(max - current, spare);
  if (left < max * 0.02) return null;
  return { to, left, rate: max / TIME, from: givers.map((side) => [side, (shields[side].current * GIVE) / spare]) };
}

/** Moves the next bit, never more than there is. Returns false at the end. */
export function runFlow(shields: ShieldArcs, flow: ShieldFlow, dt: number): boolean {
  const target = shields[flow.to];
  const wanted = Math.min(flow.left, flow.rate * dt, target.max - target.current);
  let moved = 0;
  flow.from.forEach(([side, share]) => {
    const part = Math.min(shields[side].current, wanted * share);
    shields[side].current -= part;
    moved += part;
  });
  target.current += moved;
  flow.left -= wanted;
  return moved > 0 && flow.left > 0.01;
}
