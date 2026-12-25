import type { SpaceCombatEngine } from '../src/game/spaceCombatEngine';
import type { AimedGun } from '../src/game/gunnery';
import type { HuntingZoneController } from '../src/game/zone/HuntingZoneController';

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
