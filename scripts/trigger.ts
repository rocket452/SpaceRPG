import type { SpaceCombatEngine } from '../src/game/spaceCombatEngine';
import type { AimedGun } from '../src/game/gunnery';
import type { HuntingZoneController } from '../src/game/zone/HuntingZoneController';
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

/** The part that the pilot aims at: PART=weapons before the command, "none" plays without crippling hits. */
export function aimAtPart(zone: HuntingZoneController) {
  const { PART = 'engines' } = process.env;
  zone.player.part = PART === 'none' ? undefined : (PART as Part);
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
