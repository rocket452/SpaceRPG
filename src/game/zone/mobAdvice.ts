/** What a player should know about the mobs around them right now, in a few words. The rules behind it are in mobAi.ts. */
import type { ShieldArcKey, ShipEntity } from '../../types';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import type { MobWorld } from './mobAi';
import { contact } from './packs';
import { isDown, PART_NAMES, PARTS } from './parts';

export const SIDE_NAMES = { front: 'front', port: 'left', starboard: 'right', back: 'back' };
/** `good` is a chance or the right place to be, everything else is a warning. */
export interface Advice { text: string; good: boolean }
/** An attack run that would hit the player as things stand: where it comes from in degrees clockwise from the nose, which side it hits and in how many seconds. */
export interface Run { from: number; side: ShieldArcKey; left: number }

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export function incoming({ mobs, player: { ship } }: MobWorld): Run[] {
  return mobs.flatMap((foe) => {
    const { mob } = foe;
    const cast = mob!.def.pack && mob!.cast;
    if (!cast || mob!.prey !== ship.id) return [];
    const dx = ship.position.x - cast.x;
    const dz = ship.position.z - cast.z;
    if (Math.abs(dx * Math.cos(cast.angle) - dz * Math.sin(cast.angle)) > contact(foe, ship)) return [];
    const side = SpaceCombatEngine.calculateShieldArcHit(ship.position, ship.rotation.y, { x: cast.x, y: 0, z: cast.z });
    return [{ from: (-wrap(Math.atan2(-dx, -dz) - ship.rotation.y) * 180) / Math.PI, side, left: cast.left }];
  });
}

/** One line about what matters most: attacks that are on their way, or a chance to take. */
export function alert(world: MobWorld): Advice | null {
  const { ship } = world.player;
  if (ship.isDestroyed) return null;
  const runs = incoming(world);
  if (runs.length) {
    const sides = [...new Set(runs.map((r) => SIDE_NAMES[r.side]))].join(' and ');
    const bare = runs.some((r) => ship.shields[r.side].current <= 0);
    return { good: false, text: `${runs.length > 1 ? 'Pincer' : 'Attack run'}: ${sides} in ${Math.max(0, runs[0].left).toFixed(1)} s${bare ? ', no shield there' : ''}` };
  }
  const after = world.mobs.filter((m) => m.mob!.prey === ship.id && !m.isDestroyed);
  const bell = after.find((m) => m.mob!.def.swell && m.mob!.cast);
  if (bell) {
    const cast = bell.mob!.cast!;
    const time = `Burst in ${Math.max(0, cast.left).toFixed(1)} s`;
    const caught = caughtBy(world, bell);
    if (inRing(bell, ship)) return { good: false, text: `${time}: fly on, out of the ring` };
    return { good: caught > 0, text: `${time}: ${caught ? `${caught} other${caught > 1 ? 's' : ''} in the ring` : 'you are out of the ring'}` };
  }
  if (after.some((m) => m.mob!.link)) return { good: true, text: 'Fly through the green line to steal the repair' };
  return null;
}

/** Whether a ship would be hit by a Bell that bursts now, and how many mobs would. */
export const inRing = (bell: ShipEntity, ship: ShipEntity): boolean => gap(ship.position, bell.position) < bell.mob!.cast!.length + 1;
export const caughtBy = (world: MobWorld, bell: ShipEntity): number =>
  world.mobsIn(bell.position, bell.mob!.cast!.length + 1).filter((m) => m !== bell && m.mob!.mode === 'fight').length;

/** What a ship can do about an enemy. `gapSide` is the closest side without a shield, `loaded` says that a torpedo is ready for it. */
export function advice(ship: ShipEntity, me: ShipEntity, gapSide: ShieldArcKey | null, loaded: boolean): Advice | null {
  const mob = ship.mob;
  if (!mob || mob.mode !== 'fight') return null;
  const side = SpaceCombatEngine.calculateShieldArcHit(ship.position, ship.rotation.y, me.position);
  if (gapSide && gapSide === side) return { good: true, text: loaded ? 'Open side: send a torpedo' : 'Open side: hits go into the hull' };
  const down = PARTS.filter((part) => isDown(ship, part));
  // Behind a siege ship or next to a burnt-out one there is something better to say
  if (down.length && !mob.cast && !mob.run) return { good: true, text: down.map((part) => `${PART_NAMES[part]} down: it ${mob.def.parts![part]}`)[0] };
  if (gapSide && !mob.cast && !mob.run && !mob.def.siege) return { good: false, text: `Its ${SIDE_NAMES[gapSide]} side is open, get around to it` };
  if (mob.def.pack) {
    if (mob.vent > 0) return { good: true, text: 'Burnt out, no shields: shoot it now' };
    if (mob.cast || mob.run) return { good: false, text: 'It is about to ram you' };
    return { good: false, text: mob.def.pack.leads ? 'It sends the skiffs. Without it the pack falls apart' : 'Circling. It opens up after an attack run' };
  }
  if (mob.def.swell) {
    if (mob.vent > 0) return { good: true, text: 'Limp: your hits do double, shoot it now' };
    if (mob.cast) return { good: false, text: 'It follows you until it bursts' };
    return { good: false, text: 'Waits for its turn to swell up' };
  }
  if (mob.def.mend) {
    if (mob.vent > 0) return { good: true, text: 'Shorted out, no shields: shoot it now' };
    return { good: false, text: mob.link ? 'Fly through its line to cut it' : 'Repairs the others through a line' };
  }
  if (!mob.def.siege) return null;
  const good = side === 'back';
  if (mob.cast) {
    return good ? { good, text: 'Keep hitting it, the shot can blow up inside' } : { good, text: `${mob.cast.name} in ${mob.cast.left.toFixed(1)} s, fly around behind it` };
  }
  if (mob.vent > 0) return good ? { good, text: 'It cannot turn, hit it now' } : { good, text: `Cooling down for ${mob.vent.toFixed(1)} s, get behind it` };
  if (good) return { good, text: 'Behind it: your hits do 50% more' };
  return { good, text: `${side === 'front' ? 'Thick shield in front' : 'Thin shield on this side'}, none at the back` };
}
