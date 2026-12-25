/** The player's hands on the controls. Every map uses this and nothing else to fly a ship. */
import type { ShipEntity } from '../types';
import { flightOf, stopping, turnToward } from './flight';
import { ShipCollisionHandler } from './ShipCollisionHandler';
import { ShipFlightController } from './ShipFlightController';

interface Spot { x: number; z: number }

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/** Slowest setting of the engines, as a share of the top speed. */
export const BACK = -0.25;
/** Seconds that W has to be held to go from stop to full. */
const LEVER = 1.3;

export const turnLimit = (ship: ShipEntity) => (ship.shipClass.turnRate * Math.PI) / 180;

/** Sets the turning so that the nose comes to rest on a bearing without swinging past it. */
export function pointNose(ship: ShipEntity, bearing: number) {
  const { angularVelocity, mass } = ShipFlightController.getFlightState(ship);
  const { turnPush } = flightOf({ ...ship.shipClass, mass });
  ship.targetAngularVelocity = turnToward(wrap(bearing - ship.rotation.y), angularVelocity, turnLimit(ship), turnPush);
}

/**
 * Flies to a spot like somebody at the controls would: turn first, then speed up, then stop the engines in time to come to rest there.
 * `bend` turns the heading aside for things in the way, `pace` is the share of the top speed. Returns the distance that is left.
 */
export function steerTo(ship: ShipEntity, to: Spot, { pace = 1, stop = true, bend }: { pace?: number; stop?: boolean; bend?: (heading: number, far: number) => number } = {}): number {
  const { linearVelocity: v, mass } = ShipFlightController.getFlightState(ship);
  const flight = flightOf({ ...ship.shipClass, mass });
  const x = to.x - ship.position.x;
  const z = to.z - ship.position.z;
  const far = Math.hypot(x, z);
  const top = ship.shipClass.maxSpeed;
  // A ship slides on sideways after a turn, so the nose points a little past the goal
  const along = far > 0.1 ? (v.x * x + v.z * z) / (far * far) : 0;
  const slide = 0.7 / flight.grip;
  let heading = Math.atan2(x - (v.x - along * x) * slide, z - (v.z - along * z) * slide);
  if (bend) heading += bend(heading, far);
  const off = Math.abs(wrap(heading - ship.rotation.y));
  pointNose(ship, heading);
  if (stop && far < stopping(flight, Math.hypot(v.x, v.z)) * 0.9 + 3) ship.targetSpeed = 0;
  else {
    // Slow enough to come round to a spot nearby instead of circling it
    const tight = off > 0.3 ? Math.max(top * 0.12, turnLimit(ship) * far * 0.5) : top;
    ship.targetSpeed = Math.min(tight, top * pace * clamp(Math.cos(off), 0.3, 1));
  }
  return far;
}

/** How far to turn aside for a rock that is in the way. */
export function around(ship: ShipEntity, rocks: { position: Spot; radius: number }[], heading: number, far: number): number {
  let aside = 0;
  let nearest = Math.min(38, far);
  const own = ShipCollisionHandler.getShipRadius(ship) + 1.5;
  rocks.forEach((rock) => {
    const dx = rock.position.x - ship.position.x;
    const dz = rock.position.z - ship.position.z;
    const ahead = dx * Math.sin(heading) + dz * Math.cos(heading);
    const side = dx * Math.cos(heading) - dz * Math.sin(heading);
    const room = rock.radius + own;
    if (ahead < 0 || ahead - room > nearest || Math.abs(side) > room) return;
    nearest = ahead - room;
    // Past its edge, or straight along it when already touching
    const turn = nearest < 1 && Math.hypot(ahead, side) < room ? 1.65 : Math.atan2(room - Math.abs(side) + 2, Math.max(4, ahead - rock.radius * 0.5));
    aside = -Math.sign(side || 1) * turn;
  });
  return aside;
}

export class Helm {
  /** 1 turns left, -1 right. */
  turn = 0;
  /** 1 pushes the lever up, -1 pulls it back. */
  push = 0;
  /** The ship slides on where it was going while the nose turns. */
  slide = false;
  /** A bearing that the nose is held to with the mouse. */
  face: number | null = null;
  /** A gamepad is steering. */
  pad = false;
  private turning = false;
  private notch = false;

  letGo() {
    Object.assign(this, { turn: 0, push: 0, slide: false, face: null });
  }

  /** Which way side thrusters push: where the ship is being turned, otherwise ahead. +X is on the left. */
  get way() {
    return this.turn ? { x: this.turn, z: 0 } : { x: 0, z: this.push < 0 ? -1 : 1 };
  }

  setSpeed(ship: ShipEntity, speed: number) {
    dropCourse(ship);
    ship.targetSpeed = speed;
  }

  /** Every frame, before the ship moves. */
  apply(ship: ShipEntity, dt: number) {
    const flight = ShipFlightController.getFlightState(ship);
    flight.sliding = this.slide;
    if (this.turn || this.push || this.face !== null) dropCourse(ship);
    if (this.turn) ship.targetAngularVelocity = this.turn * turnLimit(ship);
    else if (this.face !== null) pointNose(ship, this.face);
    else if (this.turning) ship.targetAngularVelocity = 0;
    this.turning = !!this.turn || this.face !== null;

    if (!this.push) this.notch = false;
    else if (!this.notch) {
      const top = ship.shipClass.maxSpeed;
      const before = ship.targetSpeed;
      const after = clamp(before + (this.push * top * dt) / LEVER, top * BACK, top);
      // The lever catches at zero, so that S stops the ship and only a second press goes backwards
      const stops = (before > 0 && after <= 0) || (before < 0 && after >= 0);
      ship.targetSpeed = stops ? 0 : after;
      this.notch = stops;
    }
  }
}

/** A click on the map: the ship flies there by itself until somebody takes the controls. */
export function setCourse(ship: ShipEntity, x: number, z: number) {
  if (!ship.isDestroyed) ship.waypoint = { x, z };
}

export function dropCourse(ship: ShipEntity) {
  if (!ship.waypoint) return;
  ship.waypoint = null;
  ship.targetAngularVelocity = 0; // or it keeps on with the turn it was making
}

/** Follows the course, if there is one. */
export function followCourse(ship: ShipEntity, bend?: (heading: number, far: number) => number) {
  if (!ship.waypoint) return;
  const far = steerTo(ship, ship.waypoint, { bend });
  const { x, z } = ShipFlightController.getFlightState(ship).linearVelocity;
  if (far > 9 || (Math.hypot(x, z) > 1.5 && far > 3)) return;
  dropCourse(ship);
  ship.targetSpeed = 0;
}
