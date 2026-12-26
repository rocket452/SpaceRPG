/** A hero leads the fleet: who follows a Rally, how long until the next one, and how a hero finds a fleet that is on the move. */
import type { ShipEntity } from '../../types';
import { gap, type Spot } from './craft';
import type { Fleet } from './Fleet';
import { HERO, type Hero } from './heroes';
import type { WarController } from './WarController';

export const LEAD = {
  /** With this many ships a Rally needs its full time until the next one. With none it would only need this share of it. */
  full: 5, least: 0.4,
  /** From this many ships on it is worth calling, and the button says so. */
  worth: 3,
  /** An enemy this close to the hero is what the ships around it fire at. */
  focus: 130,
  /** Metres to the fleet at which a hero has met it, and how far beside its way. */
  met: 26, beside: 20,
  /** The fleet waits so many seconds more for a hero who is on the way. */
  patience: 14,
};

const fights = (s: ShipEntity) => !s.craft!.station && s.craft!.def.power > 0 && s.craft!.kind !== 'drone';
/** The warships that a Rally reaches from here. */
export const followers = (war: WarController, { side, ship }: Hero): ShipEntity[] =>
  war.crafts[side].filter((s) => fights(s) && gap(s.position, ship.position) < HERO.rally.reach);

/** Seconds until the next Rally after one with so many ships. */
export const rallyRest = (hero: Hero, ships: number) =>
  HERO.rally.cooldown * (1 - hero.effects.cool) * Math.min(1, LEAD.least + ((1 - LEAD.least) * ships) / LEAD.full);

/** Whoever leads the ships at this spot, and the enemy that they are to fire at. */
export function chiefAt(war: WarController, side: Hero['side'], at: Spot): { hero: Hero; mark: ShipEntity | null } | null {
  const hero = war.heroesOf(side).find((h) => h.rally > 0 && gap(h.ship.position, at) < HERO.rally.reach);
  if (!hero) return null;
  const mark = war.find(hero.ship.targetId);
  const fits = mark && mark.team !== hero.ship.team && gap(mark.position, hero.ship.position) < LEAD.focus && !(mark.mob && mark.mob.mode === 'return');
  return { hero, mark: fits ? mark : null };
}

/** The fleet that a hero would join: the one that attacks or gathers for it, otherwise whatever is out there. */
export function fleetToJoin(war: WarController, side: Hero['side']): Fleet | null {
  const { army, clear, raid, guard, muster } = war.commanders[side];
  const out = (f: Fleet | null) => (f?.ships.length && f.mode !== 'home' ? f : null);
  return out(army) ?? (muster ? guard : null) ?? out(clear) ?? out(raid) ?? (army?.ships.length ? army : guard.ships.length ? guard : null);
}

/** Where a hero meets a fleet that keeps moving: beside its middle, at the time it takes to get there. */
export function meetingPoint(war: WarController, hero: Hero, fleet: Fleet): Spot {
  const { x, z } = fleet.centre();
  const { ship } = hero;
  const { x: vx, z: vz } = fleet.drift;
  // The drive jumps the long part of the way
  const far = gap(ship.position, { x, z });
  const speed = ship.shipClass.maxSpeed * (hero.calm && far > 140 ? 2.6 : 1);
  let time = far / speed;
  for (let i = 0; i < 4; i++) time = Math.min(45, Math.hypot(x + vx * time - ship.position.x, z + vz * time - ship.position.z) / speed);
  // On the side that the hero comes from, so that nobody flies through the middle of the fleet
  const [sin, cos] = [Math.sin(fleet.heading), Math.cos(fleet.heading)];
  const side = Math.sign((ship.position.x - x) * cos - (ship.position.z - z) * sin) || 1;
  const wide = LEAD.beside + Math.min(14, fleet.ships.length * 1.5);
  const to = { x: x + vx * time + side * cos * wide + sin * 8, z: z + vz * time - side * sin * wide + cos * 8 };
  return war.besideMoons(to);
}
