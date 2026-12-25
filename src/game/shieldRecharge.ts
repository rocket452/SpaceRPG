/**
 * How shields come back, in every map. A ship has one stream of recharge for its four sides, and the arrow keys
 * choose the side that gets it. A side under fire takes in little of it, so the way to save a side is to turn it away.
 */
import type { ShieldArcKey, ShipEntity } from '../types';

export const SIDES: ShieldArcKey[] = ['front', 'port', 'back', 'starboard'];
export const RECHARGE = {
  /** What comes back per second, as a share of one full side, unless the ship has a rate of its own. */
  stream: 0.032,
  /** A side counts as under fire until it has been left alone for this many seconds. */
  quiet: 4,
  /** What a side under fire takes in. The rest is lost. */
  underFire: 0.35,
};

export const SIDE_KEYS: Record<string, ShieldArcKey> = { ArrowUp: 'front', ArrowDown: 'back', ArrowLeft: 'port', ArrowRight: 'starboard' };

export interface Recharge {
  /** The side that gets everything, or null to share it out. */
  to: ShieldArcKey | null;
  /** Seconds since each side was last hit. */
  quiet: Record<ShieldArcKey, number>;
  stream?: number;
}

export const rechargeOf = (ship: ShipEntity): Recharge =>
  (ship.recharge ??= { to: null, quiet: { front: 99, port: 99, back: 99, starboard: 99 } });

/** Has to be told about every hit, also those that go through to the hull. */
export function noteHit(ship: ShipEntity, side: ShieldArcKey) {
  rechargeOf(ship).quiet[side] = 0;
}

/** The same side again shares it out as before. */
export function chooseSide(ship: ShipEntity, side: ShieldArcKey | null) {
  const state = rechargeOf(ship);
  state.to = state.to === side ? null : side;
}

/** `power` is what the shields get from the reactor, 1 is the usual. */
export function recharge(ship: ShipEntity, dt: number, power = 1) {
  const { shields } = ship;
  const { to, quiet, stream = RECHARGE.stream } = rechargeOf(ship);
  SIDES.forEach((side) => (quiet[side] += dt));
  const open = SIDES.filter((side) => shields[side].current < shields[side].max);
  // Nothing is wasted on a side that is full
  const takers = to && open.includes(to) ? [to] : open;
  takers.forEach((side) => {
    const arc = shields[side];
    const share = quiet[side] < RECHARGE.quiet ? RECHARGE.underFire : 1;
    arc.current = Math.min(arc.max, arc.current + (arc.max * stream * power * share * dt) / takers.length);
  });
}
