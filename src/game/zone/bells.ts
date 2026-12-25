/**
 * How Ember Bells fight. One of them at a time swells up and drifts after its prey, with a ring around it that shows
 * how far it will burst. The others only follow at a distance. The burst burns whoever is in the ring, other Bells as
 * well. So the answer is to fly on: they all trail behind in a heap, and it goes off among them. For a ship that stays
 * where it is, only the swollen one comes close. A Bell that burst or was caught lies limp for a while.
 */
import { soundManager } from '../../audio/soundManager';
import type { ShipEntity } from '../../types';
import type { SpaceCombatEngine } from '../spaceCombatEngine';
import type { HuntingZoneController, Pilot } from './HuntingZoneController';
import { burnOut, drifting } from './zoneShips';

const roll = (low: number, high: number) => low + Math.random() * (high - low);
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export function flyBell(zone: HuntingZoneController, dt: number, engine: SpaceCombatEngine, ship: ShipEntity, prey: Pilot, power: number) {
  const mob = ship.mob!;
  const { def } = mob;
  const { chase } = def.swell!;
  const cast = def.cast!;
  if (drifting(ship, dt)) return;
  const distance = gap(prey.ship.position, ship.position);

  if (mob.cast) {
    zone.steer(ship, prey.ship.position, distance > 4 ? chase : 0);
    mob.cast.x = ship.position.x;
    mob.cast.z = ship.position.z;
    mob.cast.left -= dt;
    if (mob.cast.left <= 0) burstBell(zone, engine, ship, power);
    return;
  }

  if (zone.mobs.some((m) => m.mob!.def.swell && m.mob!.cast && m.mob!.prey === mob.prey)) {
    zone.steer(ship, prey.ship.position, distance > def.distance ? def.speed : 0);
    mob.castIn = Math.max(mob.castIn, roll(1.2, 2.6));
    return;
  }

  zone.circle(ship, mob, prey.ship.position, distance);
  zone.keepApart(dt, ship, mob);
  mob.castIn -= dt;
  if (mob.castIn > 0 || distance > cast.within) return;
  const { name, shape, length, width, color, time } = cast;
  mob.cast = { name, shape, x: ship.position.x, z: ship.position.z, angle: 0, length, width, color, left: time, total: time, hurt: 0 };
  if (prey === zone.player) soundManager.playCastWarning(true);
}

/** It goes off. Without `power` it was shot before its time, and only burns its own kind. */
export function burstBell(zone: HuntingZoneController, engine: SpaceCombatEngine, ship: ShipEntity, power: number | null) {
  const mob = ship.mob!;
  const { burns, spent, sated } = mob.def.swell!;
  const { length } = mob.cast!;
  const prey = zone.pilotById(mob.prey);
  const hit = zone.strike(engine, ship, mob, power);
  mob.castIn = mob.def.cast!.cooldown * roll(0.85, 1.2);
  if (!ship.isDestroyed) burnOut(ship, hit ? sated : spent);

  const caught = zone.mobsIn(ship.position, length + 1).filter((other) => other !== ship && other.mob!.mode === 'fight');
  if (!caught.length || !prey) return;
  if (prey === zone.player) {
    soundManager.playInterrupted();
    zone.say({ ...prey.ship.position, y: 4 }, caught.length > 1 ? `${caught.length} caught in the burst!` : 'Caught in the burst!', 'crit', '#8fe9ff');
  }
  caught.forEach((other) => {
    burnOut(other, spent);
    zone.scorch(engine, other, prey, other.maxHull * burns);
  });
}
