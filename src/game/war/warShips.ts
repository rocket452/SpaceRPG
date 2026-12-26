/** Every ship that a hero can fly in the war. The other maps only know the three zone ships. */
import { KESTREL, Kestrel } from './kestrel';
import { OSPREY } from './osprey';
import { PIVOT } from './pivot';
import { ZONE_SHIPS } from '../zone/zoneData';
import { AEGIS, Aegis } from './aegis';
import { CORONA } from './corona';
import { HALBERD } from './halberd';
import { HARROW, Harrow } from './harrow';
import type { Hero } from './heroes';
import { MAGPIE, Magpie } from './magpie';
import { MASON } from './mason';
import { RAMPART, Rampart } from './rampart';
import type { Tricks, WarShip } from './tricks';
import type { WarController } from './WarController';

export const WAR_SHIPS: WarShip[] = [KESTREL, ...ZONE_SHIPS, MAGPIE, HARROW, RAMPART, MASON, OSPREY, AEGIS, HALBERD, CORONA, PIVOT];
/** Those that can face another hero. */
export const FIGHTERS = WAR_SHIPS.filter((s) => s !== MASON && !s.plain);
export const warShipFor = (classId: string) => WAR_SHIPS.find((s) => s.classId === classId) ?? WAR_SHIPS[0];

/** How each ship helps its fleet. */
export const SHIP_PART: Record<string, string> = {
  vanguard_brawler: 'Leads from the front. Its broadsides wear down stations and battleships, and it can take a beating.',
  vector_dragoon: 'Hunts miners and lone ships, and breaks stations with a charged plasma shot. Do not stay in a crowd.',
  sanctuary_support: 'Keeps your fleet alive and makes it hit harder. You earn experience and credits for every ship you repair.',
  raider_magpie: 'Steals crystal from the enemy and brings it home. Strikes from behind and gets away again.',
  siege_harrow: 'Breaks stations and whole groups with its lance from far away. Keep your fleet in front, its sides are soft.',
  guard_rampart: 'Stays in front of the fleet. Its wall stops enemy shots, and your ships fire out through it.',
  tactical_kestrel: 'Aim forward. Strip shields with 1 and 3, then hit hull with 2. Shift + E cycles power backwards.',
  carrier_osprey: 'Tab selects. E and Q give separate orders within 160 m. Shift + E or Q recalls one wing. T recalls both. Drones return beyond 200 m.',
  drone_tender: 'Break the side in front of you with the cannons, and wait until your drones pass it. Then Q sends all their torpedoes into the hull. Without a target they fly in a row ahead of you and fire where you point.',
  trial_halberd: 'A simple ship for testing. Turn a side to an enemy to break its shield, then point your bow at it and fire the torpedo.',
  sunring_corona: 'Turns better than any other ship, but cannot take much. Fire from the nose on the way in, fly past, and send the torpedo out behind you.',
  twin_pivot: 'Your heading bends the missiles. Nose at the enemy hits the side in front of you, sideways hits its flank, and flying away sends them round to the far side. Keep 25 m away.',
  works_mason: 'The only hero of your fleet, and it leaves the fighting to its warships. You mine and build for them, and each of your levels makes them all stronger.',
};

export function tricksFor(war: WarController, hero: Hero): Tricks | null {
  switch (hero.setup) {
    case KESTREL: return new Kestrel(war, hero);
    case MAGPIE: return new Magpie(war, hero);
    case HARROW: return new Harrow(war, hero);
    case RAMPART: return new Rampart(war, hero);
    case AEGIS: return new Aegis(war, hero);
    default: return null;
  }
}
