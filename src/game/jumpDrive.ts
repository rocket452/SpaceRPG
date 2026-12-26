/**
 * Ships fly the same in every map, but in the open ones the ways are long. So a ship on a long course jumps: once it is out of
 * a fight and points the right way, the drive winds up and carries it there in a straight line. Any damage before it is
 * ready breaks it off, and it has to start again. `fx/JumpGates.ts` shows how far it is.
 */
import type { ShipEntity } from '../types';
import { ShipFlightController } from './ShipFlightController';
import type { SpaceCombatEngine } from './spaceCombatEngine';
import { soundManager } from '../audio/soundManager';

/** A course longer than `least` is jumped after `wind` seconds. The jump ends `short` of the goal, or `wary` metres from an enemy. */
export const JUMP = { wind: 5, speed: 90, least: 90, short: 42, wary: 58 };

/** Radians in a second that a jumping ship turns. */
const BEND = 2.4;
/** Seconds that a broken jump is shown, before the drive can start again. */
const BROKEN = 1.5;
/** Sparks and sounds per second while it winds up. */
const PULSES = 2.4;

export interface Jump {
  running: boolean;
  /** Seconds that the drive has been winding up. */
  wound: number;
  pace: number;
  /** For a moment after damage broke it off. */
  broken: number;
  /** Hull and shields at the last look, to notice damage of any kind. */
  strength: number;
}
export const noJump = (): Jump => ({ running: false, wound: 0, pace: 0, broken: 0, strength: 0 });

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

interface Around {
  calm: boolean;
  /** An enemy is so close that it has to end. */
  close: () => boolean;
  /** Nothing is in the way on this heading. */
  clear: (heading: number) => boolean;
  /** The way to the goal, if that is not a straight line. */
  way?: () => number;
  /** It is the player's. */
  heard: boolean;
}

export function runJump(dt: number, engine: SpaceCombatEngine, ship: ShipEntity, jump: Jump, { calm, close, clear, way: route, heard }: Around) {
  const to = ship.waypoint;
  const { wind, speed, least, short } = JUMP;
  const far = to ? Math.hypot(to.x - ship.position.x, to.z - ship.position.z) : 0;
  const flight = ShipFlightController.getFlightState(ship);
  const way = to ? route?.() ?? Math.atan2(to.x - ship.position.x, to.z - ship.position.z) : 0;
  if (jump.running) {
    if (to && far > short && calm && !close()) {
      // It flies a curve around corners, and slower there
      const off = wrap(way - ship.rotation.y);
      ship.rotation.y += Math.max(-BEND * dt, Math.min(BEND * dt, off));
      jump.pace = Math.min(speed * Math.max(0.3, Math.cos(off)), jump.pace + speed * 1.4 * dt);
      flight.linearVelocity.x = Math.sin(ship.rotation.y) * jump.pace;
      flight.linearVelocity.z = Math.cos(ship.rotation.y) * jump.pace;
      flight.angularVelocity = 0;
      return;
    }
    // Comes out at its usual top speed
    Object.assign(jump, noJump());
    const { maxSpeed } = ship.shipClass;
    ship.speed = maxSpeed;
    flight.linearVelocity.x = Math.sin(ship.rotation.y) * maxSpeed;
    flight.linearVelocity.z = Math.cos(ship.rotation.y) * maxSpeed;
    engine.emitEffect({ kind: 'warpIn', position: { ...ship.position }, color: '#8fe9ff' });
    return;
  }
  const strength = ship.hull + Object.values(ship.shields).reduce((sum, { current }) => sum + current, 0);
  if (jump.wound > 0 && strength < jump.strength - 0.05) {
    if (jump.wound > 0.3) {
      jump.broken = BROKEN;
      engine.emitEffect({ kind: 'jumpBroken', shipId: ship.id });
      if (heard) soundManager.playJumpBroken();
    }
    jump.wound = 0;
  }
  jump.strength = strength;
  jump.broken = Math.max(0, jump.broken - dt);
  const ready = !jump.broken && !!to && far > least && calm && !flight.boost && Math.abs(wrap(way - ship.rotation.y)) < 0.12 && clear(way);
  const before = Math.floor(jump.wound * PULSES);
  jump.wound = ready ? jump.wound + dt : Math.max(0, jump.wound - dt * 2);
  if (ready && Math.floor(jump.wound * PULSES) > before) {
    engine.emitEffect({ kind: 'jumpCharge', shipId: ship.id, share: jump.wound / wind });
    if (heard) soundManager.playJumpCharge(jump.wound / wind);
  }
  if (jump.wound < wind) return;
  Object.assign(jump, { running: true, pace: ship.speed });
  engine.emitEffect({ kind: 'burst', shipId: ship.id });
  if (heard) soundManager.playJump();
}
