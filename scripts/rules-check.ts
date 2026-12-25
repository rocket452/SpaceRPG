/**
 * Quick checks of rules that a fight simulation does not show when they break. Ends with an error if one fails.
 *
 *   npx tsx scripts/rules-check.ts
 */
import { SpaceCombatEngine } from '../src/game/spaceCombatEngine';
import { HuntingZoneController } from '../src/game/zone/HuntingZoneController';
import { PART_TUNING, POINTS } from '../src/game/zone/parts';
import { newProgress } from '../src/game/zone/zoneProgress';
import { SIDES } from '../src/game/shieldRecharge';
import type { ShieldArcKey, ShipEntity } from '../src/types';

(globalThis as any).window ??= {}; // the sound manager looks for an audio context

let failed = 0;
const check = (what: string, ok: boolean, found?: unknown) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok    ' : 'FAILED'} ${what}${ok ? '' : ` (${JSON.stringify(found)})`}`);
};
const arena = (lineup: string) => {
  const zone = new HuntingZoneController(newProgress('vanguard_brawler'), { classId: 'vanguard_brawler', lineup, count: 1 });
  const engine = zone.createEngine();
  const foe = zone.mobs[0];
  engine.player.targetId = foe.id;
  return { zone, engine, foe };
};
const left = (ship: ShipEntity) => SIDES.map((side) => ship.shields[side].current);
/** A point just outside one side of a ship. */
const outside = (ship: ShipEntity, side: ShieldArcKey) => {
  const way = ship.rotation.y + POINTS[side];
  return { x: ship.position.x + Math.sin(way) * 3, y: 0, z: ship.position.z + Math.cos(way) * 3 };
};
const hit = (engine: SpaceCombatEngine, foe: ShipEntity, side: ShieldArcKey, damage: number) => engine.applyDamage(engine.player, foe, damage, 'phaser_beam', outside(foe, side));

for (const lineup of ['skiff', 'hauler', 'mender']) {
  for (const side of SIDES) {
    const { engine, foe } = arena(lineup);
    const before = left(foe);
    if (!before[SIDES.indexOf(side)]) continue;
    hit(engine, foe, side, 20);
    const after = left(foe);
    check(`${lineup}: a hit on the ${side} takes shield from that side only`, after.every((v, i) => (SIDES[i] === side ? v < before[i] && v > before[i] - 30 : v === before[i])), { before, after });
  }
}

{
  const { zone, engine, foe } = arena('mender');
  const before = left(foe);
  foe.shields.port.current = 10;
  hit(engine, foe, 'port', 20);
  check('a broken side leaves the others alone', foe.shields.port.current === 0 && (['front', 'back', 'starboard'] as const).every((s) => foe.shields[s].current === before[SIDES.indexOf(s)]), left(foe));
  hit(engine, foe, 'port', 5);
  check('the same salvo knocks nothing out', Object.values(foe.mob!.parts.down).every((v) => v === 0), foe.mob!.parts.down);
  zone.time += PART_TUNING.beat + 0.1;
  hit(engine, foe, 'port', 5);
  check('the next hit through the gap knocks out the chosen part', foe.mob!.parts.down.engines > 0 && foe.mob!.parts.down.weapons === 0, foe.mob!.parts.down);
  foe.mob!.parts.down.engines = 0;
  hit(engine, foe, 'port', 5);
  check('each side gives one such hit', foe.mob!.parts.down.engines === 0, foe.mob!.parts.down);
}

console.log(failed ? `${failed} failed` : 'all fine');
if (failed) process.exitCode = 1;
