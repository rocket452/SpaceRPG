/** How the computer flies the ships with tricks: when it uses E and Q, and where it points while it does. */
import type { ShipEntity } from '../../types';
import { bearing, gap, gapTo, health, type Spot, wrap } from './craft';
import { Aegis, DRONES } from './aegis';
import { Kestrel } from './kestrel';
import { Harrow, LANCE, SHOVE } from './harrow';
import type { Hero } from './heroes';
import { Magpie } from './magpie';
import { Rampart, TOW, WALL } from './rampart';
import { dockNear } from './tricks';
import type { WarController } from './WarController';

export interface Moment {
  foe: ShipEntity;
  /** Metres to the edge of the foe, and the way there. */
  far: number;
  way: number;
  danger: number;
  friends: number;
  turn: 1 | -1;
  /** From 0 to 1, how well it flies. */
  skill: number;
}
/** Where to point, and the share of the top speed. Below 0 is backwards. */
export interface Course { heading: number; pace: number }

/** Uses the abilities in a fight. Returns a course if the ship has to fly in a special way for them. */
export function flyTricks(war: WarController, hero: Hero, m: Moment): Course | null {
  const { tricks, ship } = hero;
  if (tricks instanceof Kestrel) return tricks.pilot(m.foe, m.danger, m.friends);
  if (tricks instanceof Magpie) return flyMagpie(tricks, ship, m);
  if (tricks instanceof Harrow) return flyHarrow(war, hero, tricks, m);
  if (tricks instanceof Rampart) return flyRampart(war, hero, tricks, m);
  if (tricks instanceof Aegis) return flyAegis(hero, tricks, m);
  return null;
}

function flyMagpie(magpie: Magpie, ship: ShipEntity, { foe, far, turn, skill }: Moment): Course | null {
  const source = magpie.source();
  if (!magpie.from && magpie.skillLeft === 0 && !magpie.full && source) magpie.skill();
  const station = !!foe.craft?.station;
  if (magpie.specialLeft === 0 && far < 60 && !station && health(foe) > 0.3 && Math.random() < 0.05 + 0.1 * skill) magpie.special();
  if (magpie.from) {
    // Stays close to what it robs
    const away = gapTo(magpie.from, ship.position);
    return { heading: bearing(ship.position, magpie.from.position) - turn * (away > 32 ? 0.4 : away < 16 ? 2 : 1.4), pace: 0.45 };
  }
  if (station || far > 70) return null;
  // Round to the back of its target, then nose on
  const behind: Spot = { x: foe.position.x - Math.sin(foe.rotation.y) * 24, z: foe.position.z - Math.cos(foe.rotation.y) * 24 };
  const off = Math.abs(wrap(bearing(foe.position, ship.position) - foe.rotation.y));
  if (off < 2 && Math.random() < 0.3 + skill) return { heading: bearing(ship.position, behind), pace: 1 };
  return { heading: bearing(ship.position, foe.position) + (far < 14 ? turn * 1.6 : 0), pace: far > 24 ? 0.7 : 0.35 };
}

function flyHarrow(war: WarController, hero: Hero, harrow: Harrow, { foe, far, way, turn, skill }: Moment): Course | null {
  const { ship } = hero;
  const near = war.foesNear(hero.side, ship.position, SHOVE.reach * 0.75).filter((s) => !s.craft?.station);
  if (harrow.specialLeft === 0 && (near.length >= 3 || (near.length && health(ship) < 0.6))) harrow.special();
  const off = Math.abs(wrap(way - ship.rotation.y));
  if (harrow.charging) return { heading: way, pace: 0.2 };
  if (harrow.skillLeft === 0 && far < LANCE.reach * 0.75) {
    if (off < 0.1 + 0.1 * (1 - skill) && !war.blocked(ship.position, foe.position)) harrow.skill();
    return { heading: way, pace: 0.2 };
  }
  // Its front is the strong side, and the rails point that way
  if (far < 24) return { heading: way + turn * 0.1, pace: -0.25 };
  return far < hero.setup.ranges * 0.9 ? { heading: way + turn * 0.2, pace: 0.15 } : null;
}

function flyRampart(war: WarController, hero: Hero, rampart: Rampart, { foe, far, way, danger, turn, skill }: Moment): Course | null {
  const { ship } = hero;
  const off = Math.abs(wrap(way - ship.rotation.y));
  if (!rampart.wall && rampart.skillLeft === 0 && danger > 60 && far < 75 && off < 0.6 && far > WALL.out * 0.6 && Math.random() < 0.05 + 0.15 * skill) rampart.skill();
  if (rampart.specialLeft === 0 && !rampart.prey && far > 22 && far < TOW.reach - 8 && off < TOW.ahead && !foe.craft?.station && health(foe) > 0.35 && Math.random() < 0.03 + 0.1 * skill) rampart.special();
  // Its bow towards the enemy, so that the wall stands in between
  if (far < 12) return { heading: way + turn * 0.7, pace: -0.25 };
  return far < hero.setup.ranges * 0.8 ? { heading: way + turn * 0.25, pace: rampart.wall ? 0.35 : 0.25 } : null;
}

function flyAegis(hero: Hero, aegis: Aegis, { foe, far, way, turn, skill }: Moment): Course | null {
  const { crew, worst, stock } = aegis;
  if (aegis.skillLeft === 0 && stock >= 1 && aegis.drones.length < DRONES.most && far < DRONES.reach) aegis.skill();
  if (worst && worst.hp < worst.most * 0.3 && stock < DRONES.charges - 1 && Math.random() < 0.02 + 0.08 * skill) aegis.recall();
  if (aegis.specialLeft === 0 && crew.length) {
    // At the open side if they pass one, and otherwise not for ever
    const aimed = crew.filter((d) => d.mark && (d.mark === foe || d.open));
    const open = aimed.filter((d) => d.open).length;
    if (open >= Math.max(1, crew.length * 0.4) || (aimed.length > crew.length / 2 && Math.random() < 0.004)) aegis.special();
  }
  // Its cannons point ahead, and it has nothing to win from close by
  if (far < 26) return { heading: way + turn * 1.9, pace: 0.7 };
  return far < hero.setup.ranges * 0.9 ? { heading: way + turn * 0.4, pace: far < 40 ? 0.12 : 0.3 } : null;
}

/** Robs a refinery: hidden on the way in, then close to it until the hold is full. Fights nobody unless it has to. */
export function flyRobber(war: WarController, hero: Hero, goal: Spot, danger: number): Course | null {
  const { tricks, ship } = hero;
  if (!(tricks instanceof Magpie)) return null;
  const far = gap(ship.position, goal);
  if (tricks.full || far > 130) return null;
  if (tricks.from) return flyMagpie(tricks, ship, { foe: tricks.from, far, way: 0, danger, friends: 0, turn: 1, skill: 1 });
  if (tricks.specialLeft === 0 && far < 80 && danger > 40) tricks.special();
  if (tricks.skillLeft === 0 && tricks.source()) tricks.skill();
  return { heading: war.wayPast(ship.position, goal, 9), pace: far > 45 ? 1 : 0.5 };
}

/** On the run. */
export function fleeTricks(war: WarController, hero: Hero, hunted: boolean) {
  const { tricks, ship } = hero;
  if (tricks instanceof Kestrel) {
    tricks.route('Engines');
    return;
  }
  if (tricks instanceof Aegis) {
    // They cover it
    if (hunted && tricks.skillLeft === 0 && tricks.stock >= 1 && tricks.drones.length < DRONES.most) tricks.skill();
    return;
  }
  if (tricks instanceof Harrow && tricks.charging) tricks.skill();
  if (tricks && !(tricks instanceof Rampart) && hunted && tricks.specialLeft === 0 && war.foesNear(hero.side, ship.position, tricks instanceof Harrow ? SHOVE.reach : 70).length) tricks.special();
}

/** Where a Magpie brings its crystal, once it has enough of it. */
export function wayHome(war: WarController, { tricks, side, ship }: Hero): Spot | null {
  if (!(tricks instanceof Magpie) || tricks.from || tricks.load < 1 || !(tricks.full || (tricks.load > tricks.hold * 0.4 && !tricks.source()))) return null;
  if (dockNear(war, side, ship.position, 10)) return ship.position;
  const [dock] = war.crafts[side].filter((s) => (s.craft!.kind === 'refinery' || s.craft!.kind === 'command') && s.craft!.built >= 1).sort((a, b) => gap(a.position, ship.position) - gap(b.position, ship.position));
  if (!dock) return null;
  const way = bearing(dock.position, ship.position);
  const out = dock.craft!.def.room + 4;
  return { x: dock.position.x + Math.sin(way) * out, z: dock.position.z + Math.cos(way) * out };
}
