/** Every ship that a hero can fly in the war. The other maps only know the three zone ships. */
import { KESTREL, Kestrel } from './kestrel';
import { OSPREY } from './osprey';
import { ZONE_SHIPS } from '../zone/zoneData';
import { HARROW, Harrow } from './harrow';
import type { Hero } from './heroes';
import { MAGPIE, Magpie } from './magpie';
import { MASON } from './mason';
import { RAMPART, Rampart } from './rampart';
import type { Tricks, WarShip } from './tricks';
import type { WarController } from './WarController';

export const WAR_SHIPS: WarShip[] = [KESTREL, ...ZONE_SHIPS, MAGPIE, HARROW, RAMPART, MASON, OSPREY];
/** Those that can face another hero. */
export const FIGHTERS = WAR_SHIPS.filter((s) => s !== MASON);
export const warShipFor = (classId: string) => WAR_SHIPS.find((s) => s.classId === classId) ?? WAR_SHIPS[0];

export function tricksFor(war: WarController, hero: Hero): Tricks | null {
  switch (hero.setup) {
    case KESTREL: return new Kestrel(war, hero);
    case MAGPIE: return new Magpie(war, hero);
    case HARROW: return new Harrow(war, hero);
    case RAMPART: return new Rampart(war, hero);
    default: return null;
  }
}
