/**
 * Missiles that fly in a bow. They have no arcs: the heading of the ship decides on which side of the target they come in.
 * With the nose at the target they fly straight at the side that is there, sideways they swing out and come in from that
 * side, and when the ship flies away they go all the way round to the far side. The guide on the ground, the button and the
 * missile itself all use the same curve, so what the player sees is what happens.
 */
import type { Projectile, ShieldArcKey, ShipEntity, Weapon } from '../../types';
import { forHulls } from '../gunOrder';
import { ShipModelBuilder } from '../shipModelBuilder';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import { bearing, clamp, gap, gapTo, type Spot, wrap } from './craft';
import type { WarController } from './WarController';

export interface Bow {
  from: Spot;
  /** Where the nose of the ship pointed. */
  way: number;
  /** How far that was from the target, left or right: 0 flies straight, a half turn goes round it. */
  turn: number;
  /** Where it comes in, seen from the target. */
  hit: number;
  /** Metres that it keeps out of the middle of a salvo. */
  aside: number;
}

/** A ship turns slowly, so a little less than a half turn already reaches the far side. */
const BEND = 1.25;
const STEPS = 28;
const step = (from: Spot, way: number, far: number): Spot => ({ x: from.x + Math.sin(way) * far, z: from.z + Math.cos(way) * far });

export function bowOf(from: Spot, way: number, to: Spot, aside = 0): Bow {
  const straight = bearing(from, to);
  const turn = clamp(wrap(way - straight) * BEND, -Math.PI, Math.PI);
  return { from: { x: from.x, z: from.z }, way, turn, hit: wrap(straight + Math.PI - turn), aside };
}

const curve = (a: Spot, b: Spot, c: Spot, d: Spot, t: number): Spot => {
  const s = 1 - t;
  const [i, j, k, l] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
  return { x: a.x * i + b.x * j + c.x * k + d.x * l, z: a.z * i + b.z * j + c.z * k + d.z * l };
};

/** A place on the way, from 0 at the ship to 1 at the edge of the target, wherever the target is now. */
export function spotOn({ from, way, turn, hit, aside }: Bow, to: Spot, edge: number, at: number): Spot {
  const straight = bearing(from, to);
  const half = gap(from, to) / 2;
  const much = Math.abs(turn);
  const quarter = Math.PI / 2;
  const wide = Math.max(half, edge + 9) * (much < quarter ? Math.sin(much) : 0.75 + much / Math.PI / 2) + aside;
  const middle = step(step(from, straight, half), straight + (turn < 0 ? -quarter : quarter), wide);
  const pull = 0.55 * Math.max(half, wide);
  if (at < 0.5) return curve(from, step(from, way, pull), step(middle, straight, -pull), middle, at * 2);
  const end = step(to, hit, edge);
  return curve(middle, step(middle, straight, pull), step(end, hit, pull), end, at * 2 - 1);
}

/** The side of a ship that a missile hits, if it comes in from there. */
export const sideAt = (target: ShipEntity, hit: number): ShieldArcKey =>
  SpaceCombatEngine.calculateShieldArcHit(target.position, target.rotation.y, { ...step(target.position, hit, 10), y: 0 });

export function edgeOf(target: ShipEntity, side: ShieldArcKey): number {
  const { modelType } = target.shipClass;
  return target.shields[side].current > 0 ? ShipModelBuilder.getShieldRadius(modelType) : ShipModelBuilder.getHullRadius(modelType);
}

export interface Course { bow: Bow; side: ShieldArcKey; edge: number; spots: Spot[]; length: number; /** Something is in the way after this many spots. */ stopped: number | null }

/** The way of a missile that would leave now. */
export function courseOf(war: WarController, ship: ShipEntity, target: ShipEntity, way = ship.rotation.y): Course {
  const bow = bowOf(ship.position, way, target.position);
  const side = sideAt(target, bow.hit);
  const edge = edgeOf(target, side);
  const spots = [bow.from];
  let length = 0;
  let stopped: number | null = null;
  for (let i = 1; i <= STEPS; i++) {
    const spot = spotOn(bow, target.position, edge, i / STEPS);
    length += gap(spots[i - 1], spot);
    // A refinery stands so close to its moon that the last metres do not count
    if (stopped === null && i < STEPS - 1 && war.blocked(spots[i - 1], spot)) stopped = i;
    spots.push(spot);
  }
  return { bow, side, edge, spots, length, stopped };
}

/** Seconds until a missile of the ship is there. */
const flightTime = (length: number, { bends }: Weapon) => length / (bends?.speed ?? 40);
export const missileOf = (ship: ShipEntity): Weapon | undefined => ship.weapons.find((w) => w.bends);

/** Why the missiles of a ship cannot start, for the hint above the buttons. */
export function whyNoMissile(war: WarController, ship: ShipEntity, target: ShipEntity): string | null {
  const weapon = missileOf(ship)!;
  const far = gapTo(target, ship.position);
  if (far > weapon.range - 1) return 'Too far away, fly closer';
  if (far < weapon.bends!.least) return `Too close for missiles, get ${weapon.bends!.least} m away`;
  return courseOf(war, ship, target).stopped === null ? null : 'Something is in the way, turn to bend the missiles around it';
}

/** The missiles of one press. They fan out a little and come in together. */
export function salvo(ship: ShipEntity, weapon: Weapon, target: ShipEntity, damage: number, id: string): Projectile[] {
  const { shots } = weapon.bends!;
  const [out, y, ahead] = weapon.mountAt ?? [0, 0.4, 0];
  const [sin, cos] = [Math.sin(ship.rotation.y), Math.cos(ship.rotation.y)];
  return Array.from({ length: shots }, (_, i) => {
    const x = (i % 2 ? -1 : 1) * out;
    const from = { x: ship.position.x + x * cos + ahead * sin, z: ship.position.z - x * sin + ahead * cos };
    const fan = i - (shots - 1) / 2;
    const bow = bowOf(from, ship.rotation.y, target.position, fan * 3);
    bow.hit += fan * 0.05;
    return {
      id: `${id}_${i}`, ownerId: ship.id, targetId: target.id, weaponType: weapon.type, position: { ...from, y: ship.position.y + y }, velocity: { x: sin, y: 0, z: cos },
      damage: damage / shots, isTorpedo: true, hasLaunched: false, launchDelay: i * 0.13, color: weapon.color, scale: shots > 1 ? 0.5 : 0.95, lifetime: 14, own: true,
      bow: { ...bow, at: 0, goal: { x: target.position.x, z: target.position.z }, edge: edgeOf(target, sideAt(target, bow.hit)) },
    };
  });
}

/** Moves a missile along its bow, which follows the target. Returns whether it is there. */
export function flyMissile(shot: Projectile, dt: number, speed: number, target: ShipEntity | undefined): boolean {
  const { bow, position, velocity } = shot;
  if (!bow) return true;
  if (target) {
    Object.assign(bow.goal, { x: target.position.x, z: target.position.z });
    bow.edge = edgeOf(target, sideAt(target, bow.hit));
  }
  const now = spotOn(bow, bow.goal, bow.edge, bow.at);
  const near = Math.max(0.05, gap(now, spotOn(bow, bow.goal, bow.edge, Math.min(1, bow.at + 0.01))) / 0.01);
  // It picks up speed on its first metres
  bow.at += (speed * Math.min(1, 0.45 + bow.at * 4) * dt) / near;
  const next = spotOn(bow, bow.goal, bow.edge, Math.min(1, bow.at));
  const moved = gap(position, next);
  if (moved > 0.001) Object.assign(velocity, { x: ((next.x - position.x) / moved) * speed, z: ((next.z - position.z) / moved) * speed });
  Object.assign(position, next);
  position.y += (0 - position.y) * Math.min(1, dt * 2);
  return bow.at >= 1;
}

/** Turns away from the target that a computer pilot thinks about: straight, to the side, and nearly away from it. */
const CHOICES = [0, 0.95, -0.95, 1.5, -1.5, 2.3, -2.3];

/** Where a pilot with missiles points its nose: at the weakest side that it can reach from here, and away from whoever comes close. */
export function aimMissiles(war: WarController, ship: ShipEntity, target: ShipEntity, far: number): number {
  const straight = bearing(ship.position, target.position);
  const swarm = missileOf(ship)!;
  const heavy = ship.weapons.find((w) => w.bends && forHulls(w));
  let best = 0;
  let least = Infinity;
  CHOICES.forEach((turn) => {
    const { side, stopped, length } = courseOf(war, ship, target, straight + turn);
    const own = sideAt(ship, ship.rotation.y - turn); // the side that the target sees once it has turned
    const cost = target.shields[side].current * (heavy && heavy.currentCooldown < 2 ? 1.6 : 1) + flightTime(length, swarm) * 22
      + Math.abs(turn) * Math.max(0, far - 52) * 9 + (Math.PI - Math.abs(turn)) * Math.max(0, 46 - far) * 7
      + Math.abs(wrap(straight + turn - ship.rotation.y)) * 18 - ship.shields[own].current * 0.25 + (stopped === null ? 0 : 400);
    if (cost < least) [least, best] = [cost, turn];
  });
  return best;
}
