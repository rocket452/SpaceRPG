/** What a Solace does for its fleet: it finds the ship that needs it most, repairs it, and makes it fight harder for a while. */
import type { ShipEntity } from '../../types';
import { DirectionalShieldSystem } from '../DirectionalShieldSystem';
import { SIDES } from '../shieldRecharge';
import { isHeal } from '../shipGuns';
import { gap, health } from './craft';
import type { Hero } from './heroes';
import type { WarController } from './WarController';

export const HELP = {
  /** Ships of the fleet get this many times what a hero gets back from a Mend, and this share of the wave. */
  mend: 2.2, wave: 0.55,
  /** A repaired ship does this much more damage, by rank of the ability, and takes this much less. */
  lift: [0, 0.18, 0.22, 0.26, 0.3], shelter: 0.1,
  /** Seconds that this lasts after a Mend and after a wave. */
  mendTime: 10, waveTime: 6,
  /** For every point of hull or shield that a ship of the fleet gets back. */
  xp: 0.04, credits: 0.05,
  /** Below this share of its strength a ship needs repairs. */
  hurt: 0.93,
};

const strength = (ship: ShipEntity) => ship.hull + SIDES.reduce((sum, side) => sum + ship.shields[side].current, 0);
const most = (ship: ShipEntity) => ship.maxHull + SIDES.reduce((sum, side) => sum + ship.shields[side].max, 0);

/** Restores hull and shields and says how much of it was missing. */
export function repairShip(ship: ShipEntity, shield: number, hull: number): number {
  const before = strength(ship);
  DirectionalShieldSystem.restoreShields(ship, shield);
  ship.hull = Math.min(ship.maxHull, ship.hull + hull);
  return strength(ship) - before;
}

/** Ships of the fleet and heroes that can be repaired, no stations. */
const friendsNear = (war: WarController, hero: Hero, reach: number) =>
  [...war.crafts[hero.side].filter((s) => !s.craft!.station), ...war.heroesOf(hero.side).map((h) => h.ship)].filter((s) => !s.isDestroyed && gap(s.position, hero.ship.position) <= reach);

const mendReach = (hero: Hero) => Math.min(...hero.ship.weapons.filter(isHeal).map((w) => w.range));

/**
 * Whom E would repair now: the friendly ship that the hero picked, otherwise the one that needs it most.
 * When nobody does, a warship in a fight, which then hits harder.
 */
export function patientFor(war: WarController, hero: Hero): ShipEntity | null {
  const { ship } = hero;
  const reach = mendReach(hero);
  const picked = war.find(ship.targetId);
  if (picked && picked !== ship && picked.team === ship.team && (picked.craft?.built ?? 1) >= 1 && gap(picked.position, ship.position) <= reach) return picked;
  if (health(ship) < 0.5) return ship;
  const near = friendsNear(war, hero, reach);
  // Big ships that lost a lot come first, but nobody waits until it is lost
  const need = (s: ShipEntity) => (most(s) - strength(s)) * (1 + 1.5 * (1 - s.hull / s.maxHull)) * (s === ship ? 1.2 : 1) * (s.craft && !s.craft.def.power ? 0.5 : 1);
  const hurt = near.filter((s) => health(s) < HELP.hurt).sort((a, b) => need(b) - need(a))[0];
  if (hurt) return hurt;
  return near.filter((s) => s.craft?.foe && s.craft.def.power && s.craft.liftFor < 2).sort((a, b) => b.craft!.def.power - a.craft!.def.power)[0] ?? null;
}

/** The ship fights harder for a while. Only ships of the fleet, a hero has its own ways. */
export function lift(ship: ShipEntity, rank: number, seconds: number) {
  if (!ship.craft) return;
  ship.craft.lift = Math.max(ship.craft.liftFor > 0 ? ship.craft.lift : 0, HELP.lift[rank]);
  ship.craft.liftFor = Math.max(ship.craft.liftFor, seconds);
}

/** The bounty for repairs. It comes in small amounts, so it is collected first. */
export function reward(war: WarController, hero: Hero, points: number) {
  if (points <= 0) return;
  hero.mended += points;
  hero.owed += points;
  if (hero.owed < 250) return;
  war.teach(hero, Math.round(hero.owed * HELP.xp), hero.ship.position);
  war.pay(hero, Math.round(hero.owed * HELP.credits), hero.ship.position);
  hero.owed = 0;
}
