import { SpaceCombatEngine as Engine, type SpaceCombatEngine } from '../src/game/spaceCombatEngine';
import type { ShipEntity } from '../src/types';
import type { AimedGun } from '../src/game/gunnery';
import type { HuntingZoneController } from '../src/game/zone/HuntingZoneController';
import { inside } from '../src/game/zone/mobAi';
import { loadout, mountWeapon, take } from '../src/game/zone/arsenal';
import { makeOf } from '../src/game/zone/makes';
import { yardWeapon } from '../src/game/zone/shipyard';
import { fitModule, moduleOf } from '../src/game/zone/modules';
import { chooseSide } from '../src/game/shieldRecharge';
import type { Part } from '../src/game/zone/parts';

/** Knocked-out parts since the last call: of the enemies, and of the pilot's own ship. */
export const knocks = { done: 0, taken: 0 };
const before = new WeakMap<Record<Part, number>, Record<Part, number>>();
const fresh = (now: Record<Part, number>) => {
  const old = before.get(now);
  before.set(now, { ...now });
  return (Object.keys(now) as Part[]).filter((part) => now[part] > (old?.[part] ?? 0)).length; // these only count down otherwise
};
export function countKnocks(zone: HuntingZoneController) {
  zone.mobs.forEach((m) => (knocks.done += fresh(m.mob!.parts.down)));
  knocks.taken += fresh(zone.player.hurt);
}

/**
 * ENGINE=gyro SHIELD=prow COIL=breach WEAVE=plated before the command puts these into the slots, see MODULES. Call `useSlots` in every step to make use of them.
 * GUNS=heavy TUBES=swift turns all guns and torpedoes on board into that make, see MAKES.
 */
export function chooseSlots(zone: HuntingZoneController) {
  const { ENGINE, SHIELD, COIL, WEAVE, GUNS, TUBES } = process.env;
  const parts = [ENGINE, SHIELD, COIL, WEAVE].filter(Boolean);
  loadout(zone.progress).forEach(({ mount, weapon }) => {
    const make = weapon.disables ? TUBES : GUNS;
    if (!make || make === 'plain') return;
    const other = yardWeapon(`${weapon.kind}.${make}`);
    if (!makeOf(make) || !other) throw new Error(`There is no ${make} ${weapon.kind}`);
    take(zone.progress, other);
    mountWeapon(zone.progress, other.id, mount.id);
  });
  if (GUNS || TUBES) zone.refit();
  parts.forEach((id) => {
    const module = moduleOf(id);
    if (!module) throw new Error(`There is no part called ${id}`);
    zone.progress.modules.push(module.id);
    fitModule(zone.progress, module);
  });
  if (parts.length) zone.refitModules();
}

/**
 * What a pilot does with the slots: picks the side that faces the closest enemy with the arrow keys, and boosts out of marked ground.
 * With BOOST=1 it also boosts whenever it can while somebody is after it, which is what an Ember drive is for.
 */
export function useSlots(zone: HuntingZoneController, engine: SpaceCombatEngine) {
  const { ship } = zone.player;
  const far = (m: { position: { x: number; z: number } }) => Math.hypot(m.position.x - ship.position.x, m.position.z - ship.position.z);
  const after = zone.mobs.filter((m) => !m.isDestroyed && m.mob!.mode === 'fight' && m.mob!.prey === ship.id).sort((a, b) => far(a) - far(b));
  if (!after.length) return;
  const { x, z } = after[0].position;
  const side = SpaceSide(ship, { x, z });
  if (process.env.ARROWS !== '0' && ship.recharge?.to !== side && (ship.recharge?.picks || !ship.recharge?.to) && ship.shields[side].current < ship.shields[side].max * 0.6) chooseSide(ship, side);
  const cast = zone.mobs.map((m) => m.mob!.cast).find((c) => c && c.left < c.total - 0.7 && inside(c, ship.position, 4));
  if (!cast && !(process.env.BOOST && far(after[0]) < 45)) return;
  if (cast) {
    // To the side of the lane that is closer, as seen from the ship
    const out = Math.sign((ship.position.x - cast.x) * Math.cos(cast.angle) - (ship.position.z - cast.z) * Math.sin(cast.angle)) || 1;
    engine.helm.turn = Math.sign(Math.cos(cast.angle) * out * Math.cos(ship.rotation.y) + Math.sin(cast.angle) * out * Math.sin(ship.rotation.y)) || 1;
  }
  engine.boost();
  engine.helm.turn = 0;
}
const SpaceSide = (ship: ShipEntity, at: { x: number; z: number }) => Engine.calculateShieldArcHit(ship.position, ship.rotation.y, { ...at, y: 0 });

/** The torpedoes on board: PART=weapons before the command makes them all knock out that part, "none" takes them away. */
export function choosePart(zone: HuntingZoneController) {
  const { PART } = process.env;
  const kind = { engines: 'stall', weapons: 'jam', shields: 'drain' }[PART ?? ''];
  if (!PART) return;
  const { progress } = zone;
  loadout(progress).filter(({ weapon }) => weapon.disables).forEach(({ mount }) => mountWeapon(progress, kind ?? 'pulse', mount.id));
  zone.refit();
}

/**
 * The finger of a simulated pilot, asked in every step: presses the fire key `delay` seconds after a gun is ready and
 * points at somebody. `patient` pilots save a shot for as long as `patient` says so, but not for ever.
 */
export function trigger(delay: number) {
  let seen = 0;
  let presses = 0;
  const press = (zone: HuntingZoneController, engine: SpaceCombatEngine, step: number, patient?: (gun: AimedGun) => boolean) => {
    const guns = zone.guns();
    const ready = guns.map((g, i) => ({ g, i })).filter(({ g }) => g.ready && (seen > 4 || !patient?.(g)));
    seen = guns.some((g) => g.ready) ? seen + step : 0;
    if (!ready.length || seen < delay) return;
    const all = ready.length === guns.filter((g) => g.ready).length;
    if (all) zone.fire(engine);
    else ready.forEach(({ i }) => zone.fire(engine, i));
    presses += all ? 1 : ready.length;
    seen = 0;
  };
  return { press, presses: () => presses, reset: () => { seen = 0; presses = 0; } };
}
