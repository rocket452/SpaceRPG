/**
 * How ships accelerate, slide and turn. Every map uses these numbers, and they come from the three
 * ship classes of the Leviathan fight, so that a ship feels the same everywhere.
 */
import type { ShipClass } from '../types';

export interface Flight {
  /** Top speed in metres per second. */
  top: number;
  /** How fast the engines come up and go down, per second. */
  push: number;
  brake: number;
  /** How quickly the ship follows its engines instead of sliding on, per second. Low for heavy ships. */
  grip: number;
  /** Turning, in radians per second, and how fast it gets there. */
  turn: number;
  turnPush: number;
}

type Hull = Pick<ShipClass, 'maxSpeed' | 'acceleration' | 'turnRate'> & { mass?: number };

/** Engine power raises acceleration and turning. These are the shares at balanced power. */
export const BALANCED = { accel: 1 + 0.5 / 3, turn: 1 + 0.4 / 3, top: 1 + 0.4 / 3 };

export function flightOf({ maxSpeed, acceleration, turnRate, mass = 1500 }: Hull, power: { accel: number; turn: number } = BALANCED): Flight {
  const push = ((acceleration * 1000) / mass) * 10 * power.accel;
  return { top: maxSpeed, push, brake: push * 0.7, grip: 1200 / mass, turn: ((turnRate * Math.PI) / 180) * power.turn, turnPush: 1800 / mass };
}

/** Turning is best at about a third of the top speed and widens above it. */
export const turnShare = (speed: number): number =>
  speed <= 0.35 ? 1 + (Math.max(0, speed) / 0.35) * 0.45 : 1.45 - ((Math.min(1, speed) - 0.35) / 0.65) * 0.65;

/** How fast to turn now to come to rest `off` radians further on, without swinging past it. */
export function turnToward(off: number, now: number, most: number, push: number): number {
  const rest = off - (now * Math.abs(now)) / (2 * push); // where the turn that is running would end
  return Math.max(-most, Math.min(most, Math.sign(rest) * Math.min(Math.sqrt(2 * push * 0.7 * Math.abs(off)), Math.abs(rest) * 5)));
}

/** The one emergency manoeuvre that every ship has. It pushes along the nose, so it only helps those who point the right way. */
export const BOOST = { time: 3, cooldown: 16, top: 1.5, grip: 2.6, turn: 0.6 };

/** Slowest setting of the engines, as a share of the top speed. */
export const BACK = -0.25;

/** What the engine of a ship does differently from the usual one, see zone/modules.ts. */
export interface Drive {
  back?: number;
  boost?: typeof BOOST;
  /** The boost pushes the ship aside or back instead of ahead: this far, in so many seconds, whatever it weighs. */
  jump?: { metres: number; time: number };
}

type Driven = { drive?: Drive };
export const boostOf = (ship: Driven) => ship.drive?.boost ?? BOOST;
export const backOf = (ship: Driven) => ship.drive?.back ?? BACK;

/** Seconds from a stop to nine tenths of the top speed. */
export function spoolUp({ top, push, grip }: Flight): number {
  const step = 0.05;
  let [engines, speed, time] = [0, 0, 0];
  while (speed < top * 0.9) {
    engines = Math.min(top, engines + push * step);
    speed += (engines - speed) * grip * step;
    time += step;
  }
  return time;
}

/** How far a ship still goes once the engines are told to stop. */
export const stopping = (f: Flight, speed: number): number => speed / f.grip + (speed * speed) / (2 * f.brake);
