import type { SpaceCombatEngine } from '../src/game/spaceCombatEngine';
import type { AimedGun } from '../src/game/gunnery';
import type { HuntingZoneController } from '../src/game/zone/HuntingZoneController';
import { loadout } from '../src/game/zone/arsenal';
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

/** The torpedoes on board: PART=weapons before the command makes them all knock out that part, "none" takes them away. */
export function choosePart(zone: HuntingZoneController) {
  const { PART } = process.env;
  const kind = { engines: 'stall', weapons: 'jam', shields: 'drain' }[PART ?? ''];
  if (!PART) return;
  const { progress } = zone;
  loadout(progress).filter(({ weapon }) => weapon.disables).forEach(({ item }) => (item.kind = kind ?? 'pulse'));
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
