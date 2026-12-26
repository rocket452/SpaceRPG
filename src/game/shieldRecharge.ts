/**
 * How shields come back, in every map. By itself a ship gets very little back, shared out between its four sides. An
 * arrow key moves strength that is still there: for some seconds the chosen side takes it from the other three.
 */
import type { ShieldArcKey, ShipEntity } from '../types';

export const SIDES: ShieldArcKey[] = ['front', 'port', 'back', 'starboard'];
export const RECHARGE = {
  /** What comes back per second, as a share of one full side, unless the ship has a rate of its own. */
  stream: 0.008,
  /** A side counts as under fire until it has been left alone for this many seconds. */
  quiet: 4,
  /** What a side under fire takes in of that. The rest is lost. */
  underFire: 0.35,
  /**
   * An arrow key: for how many seconds, what moves over in each of them as a share of one full side, and seconds until
   * it works again. Without the last one, or with much more moving over, a ship that parks and only presses the key wins.
   */
  shift: { time: 10, rate: 0.05, rest: 20 },
};

export const SIDE_KEYS: Record<string, ShieldArcKey> = { ArrowUp: 'front', ArrowDown: 'back', ArrowLeft: 'port', ArrowRight: 'starboard' };

export interface Recharge {
  /** The side that takes from the others, or null. */
  to: ShieldArcKey | null;
  /** Seconds that it still does, and seconds until it works again. */
  left: number;
  rest: number;
  /** Seconds since each side was last hit. */
  quiet: Record<ShieldArcKey, number>;
  stream?: number;
  /** With a Mirror shield the arrow keys only pick a side, for as long as the pilot wants. */
  picks?: boolean;
}

export const rechargeOf = (ship: ShipEntity): Recharge =>
  (ship.recharge ??= { to: null, left: 0, rest: 0, quiet: { front: 99, port: 99, back: 99, starboard: 99 } });

/** Has to be told about every hit, also those that go through to the hull. */
export function noteHit(ship: ShipEntity, side: ShieldArcKey) {
  rechargeOf(ship).quiet[side] = 0;
}

/** An arrow key. The same side again or null ends it early, another side gets what is left of the time. Says whether anything happened. */
export function chooseSide(ship: ShipEntity, side: ShieldArcKey | null): boolean {
  const state = rechargeOf(ship);
  const { shift } = RECHARGE;
  if (state.to && (!side || side === state.to)) {
    Object.assign(state, { to: null, left: 0, rest: state.picks ? 0 : shift.rest });
    return true;
  }
  if (!side || (!state.to && state.rest > 0)) return false;
  if (!state.to) state.left = shift.time;
  state.to = side;
  return true;
}

/** Moves strength to the chosen side. The strongest of the others gives most, and nothing gets lost on the way. */
export function shiftShields(ship: ShipEntity, dt: number) {
  const state = rechargeOf(ship);
  const { shift } = RECHARGE;
  if (state.picks) return;
  state.rest = Math.max(0, state.rest - dt);
  if (!state.to) return;
  const arc = ship.shields[state.to];
  const others = SIDES.filter((side) => side !== state.to).map((side) => ship.shields[side]);
  const all = others.reduce((sum, { current }) => sum + current, 0);
  const moved = Math.min(arc.max * shift.rate * Math.min(dt, state.left), arc.max - arc.current, all);
  if (moved > 0) {
    others.forEach((other) => (other.current -= (moved * other.current) / all));
    arc.current += moved;
  }
  state.left -= dt;
  if (state.left <= 0) Object.assign(state, { to: null, left: 0, rest: shift.rest });
}

const share = (ship: ShipEntity, side: ShieldArcKey) => ship.shields[side].current / (ship.shields[side].max || 1);
/** What a computer pilot does with the arrow keys: saves a side that is about to break, as long as the others have more. */
export function saveSide(ship: ShipEntity) {
  const { to, rest, quiet } = rechargeOf(ship);
  if (to || rest > 0) return;
  const [side] = SIDES.filter((s) => quiet[s] < 3).sort((a, b) => share(ship, a) - share(ship, b));
  if (!side || share(ship, side) > 0.4) return;
  const others = SIDES.filter((s) => s !== side).reduce((sum, s) => sum + share(ship, s), 0) / 3;
  if (others > share(ship, side) + 0.2) chooseSide(ship, side);
}

/** `power` is what the shields get from the reactor, 1 is the usual. */
export function recharge(ship: ShipEntity, dt: number, power = 1) {
  const { shields } = ship;
  const { quiet, stream = RECHARGE.stream } = rechargeOf(ship);
  SIDES.forEach((side) => (quiet[side] += dt));
  shiftShields(ship, dt);
  // Nothing is wasted on a side that is full
  const open = SIDES.filter((side) => shields[side].current < shields[side].max);
  open.forEach((side) => {
    const arc = shields[side];
    const part = quiet[side] < RECHARGE.quiet ? RECHARGE.underFire : 1;
    arc.current = Math.min(arc.max, arc.current + (arc.max * stream * (ship.rechargeRate ?? 1) * power * part * dt) / open.length);
  });
}
