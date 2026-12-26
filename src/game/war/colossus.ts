/**
 * The Glass Colossus, the one enemy in this war that needs more than one ship. Its four plates are its shield sides, and a
 * plate that broke stays broken, so it pays to keep hitting the same one. It takes turns: a Glare down a lane that it
 * marks first, twice, then it draws light in for a burst all around. After the burst all its plates are open for a while.
 */
import { soundManager } from '../../audio/soundManager';
import type { ShipEntity } from '../../types';
import type { SpaceCombatEngine } from '../spaceCombatEngine';
import { type MobWorld, type Prey, steer, strike } from '../zone/mobAi';
import { burnOut, drifting } from '../zone/zoneShips';
import { bearing, clamp, gap, roll, wrap } from './craft';

/** How far the burst reaches, the seconds that it takes, its damage, and how long the plates are open afterwards. */
const BURST = { name: 'Shatter', reach: 33, time: 5.4, damage: 150, open: 6, color: '#ff9ee0' };

export function flyColossus(world: MobWorld, dt: number, engine: SpaceCombatEngine, ship: ShipEntity, prey: Prey, power: number) {
  const mob = ship.mob!;
  const { def } = mob;
  if (drifting(ship, dt)) return;
  const { cast } = mob;
  if (cast) {
    ship.targetSpeed = 0;
    ship.targetAngularVelocity = cast.shape === 'lane' ? clamp(wrap(cast.angle - ship.rotation.y) * 3, -0.6, 0.6) : 0;
    cast.left -= dt;
    if (cast.left > 0) return;
    const burst = cast.shape === 'circle';
    strike(world, engine, ship, power);
    if (gap(world.player.ship.position, ship.position) < 130) {
      engine.listen(ship.position);
      soundManager.playSunlance();
    }
    mob.castIn = def.cast!.cooldown * roll(0.85, 1.15);
    if (burst) burnOut(ship, BURST.open);
    return;
  }

  const far = gap(prey.ship.position, ship.position);
  steer(world, ship, prey.ship.position, far > def.distance ? def.speed : 0);
  const { attack } = def;
  const near = world.pilots.filter((p) => !p.safe && !p.ship.isDestroyed && gap(p.ship.position, ship.position) < attack!.range);
  mob.attackIn -= dt;
  if (mob.attackIn <= 0 && near.length) {
    mob.attackIn = attack!.cooldown * roll(0.85, 1.2);
    // Its light goes to the three that are closest
    [...near].sort((a, b) => gap(a.ship.position, ship.position) - gap(b.ship.position, ship.position)).slice(0, 3)
      .forEach((p) => world.shoot(engine, ship, p.ship, attack!.damage * power, attack!.color, 1));
  }
  mob.castIn -= dt;
  if (mob.castIn > 0 || !near.length) return;
  mob.ran++;
  if (mob.ran % 3 === 0) {
    const { name, reach, time, damage, color } = BURST;
    mob.cast = { name, shape: 'circle', x: ship.position.x, z: ship.position.z, angle: 0, length: reach, width: reach, color, left: time, total: time, hurt: 0, damage };
  } else {
    // At anybody around, more often at the one that hurts it most
    const mark = Math.random() < 0.5 && far < def.cast!.within ? prey : near[Math.floor(Math.random() * near.length)];
    const { name, length, width, color, time } = def.cast!;
    mob.cast = { name, shape: 'lane', x: ship.position.x, z: ship.position.z, angle: bearing(ship.position, mark.ship.position), length, width, color, left: time, total: time, hurt: 0 };
  }
  if (gap(world.player.ship.position, ship.position) < 100) soundManager.playCastWarning(true);
}
