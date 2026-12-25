/**
 * Quick checks of rules that a fight simulation does not show when they break. Ends with an error if one fails.
 *
 *   npx tsx scripts/rules-check.ts
 */
import * as THREE from 'three';
import { SpaceCombatEngine } from '../src/game/spaceCombatEngine';
import { HuntingZoneController } from '../src/game/zone/HuntingZoneController';
import { PART_TUNING, PARTS, POINTS, runParts } from '../src/game/zone/parts';
import { type Build, fits, HULLS, toWeapon, YARD_WEAPONS, yardWeapon } from '../src/game/zone/shipyard';
import { zoneShipFor } from '../src/game/zone/zoneData';
import { burnOut, drifting } from '../src/game/zone/zoneShips';
import { ShipModelBuilder } from '../src/game/shipModelBuilder';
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

{
  // Ships from the shipyard: every torpedo knocks out its own part, and guns none
  const built = (mounts: Record<string, string>, lineup = 'mender') => {
    const build: Build = { id: 'test', name: 'Test', classId: 'vanguard_brawler', mounts };
    const zone = new HuntingZoneController(newProgress('vanguard_brawler'), { classId: build.classId, build, lineup, count: 1 });
    const engine = zone.createEngine();
    const foe = zone.mobs[0];
    engine.player.targetId = foe.id;
    foe.hull = foe.maxHull = 5000;
    return { zone, engine, foe };
  };
  const strike = (engine: SpaceCombatEngine, foe: ShipEntity, side: ShieldArcKey, type: string, damage = 150) => engine.applyDamage(engine.player, foe, damage, type, outside(foe, side));
  for (const { id, type, disables } of YARD_WEAPONS.filter((w) => w.disables)) {
    const { engine, foe } = built({ bow: id });
    const { parts } = foe.mob!;
    const before = foe.shields.port.current;
    strike(engine, foe, 'port', type);
    check(`${id}: a shield stops nearly all of it`, foe.hull === 5000 && foe.shields.port.current < before && foe.shields.port.current > before - 20, [foe.hull, foe.shields.port]);
    check(`${id}: and it knocks nothing out`, PARTS.every((part) => !parts.down[part]), parts.down);
    foe.shields.port.current = 0;
    strike(engine, foe, 'port', type);
    check(`${id}: on the bare hull it does good damage`, foe.hull < 5000 - 120, foe.hull);
    check(`${id}: and knocks out the ${disables}, nothing else`, PARTS.every((part) => parts.down[part] > 0 === (part === disables)), parts.down);
    parts.down[disables!] = 1;
    foe.shields.port.current = 0;
    strike(engine, foe, 'port', type);
    check(`${id}: every hit does it again`, parts.down[disables!] === PART_TUNING.down, parts.down);
  }
  {
    const { zone, engine, foe } = built({ bow: 'drain', left: 'battery' });
    const before = left(foe);
    foe.shields.port.current = 0;
    strike(engine, foe, 'port', 'drain_torpedo', 1);
    check('knocked-out shields are gone on all sides', left(foe).every((v) => v === 0), left(foe));
    foe.mob!.parts.down.shields = 0.01;
    runParts(foe, 0.02);
    check('and come back as they were', SIDES.every((side, i) => foe.shields[side].current === (side === 'port' ? 0 : before[i])), left(foe));
    zone.time += 5;
    strike(engine, foe, 'port', 'heavy_cannon', 20);
    check('guns of a built ship knock nothing out', PARTS.every((part) => !foe.mob!.parts.down[part]), foe.mob!.parts.down);
  }
  {
    const { engine, foe } = built({ bow: 'drain' }, 'skiff');
    burnOut(foe, 1);
    strike(engine, foe, 'back', 'drain_torpedo', 1);
    drifting(foe, 1.1);
    check('shields stay out when the enemy recovers from its own mistake', left(foe).every((v) => v === 0), left(foe));
    foe.mob!.parts.down.shields = 0.01;
    runParts(foe, 0.02);
    check('and are back after that', foe.shields.front.current > 0 && foe.shields.back.current === 0, left(foe));
  }
  {
    const { zone, engine, foe } = built({ bow: 'stall', turret: 'beam' });
    Object.assign(engine.player.position, { x: foe.position.x, z: foe.position.z - 30 });
    engine.player.rotation.y = 0;
    foe.rotation.y = Math.PI;
    const fired = () => engine.player.weapons.filter((w) => w.currentCooldown > 0).map((w) => w.model).join();
    zone.fire(engine);
    check('the key for all guns saves a torpedo from a shield', fired() === 'beam', fired());
    zone.fire(engine, 0);
    check('its own key fires it anyway', fired() === 'stall,beam', fired());
  }
  // What the shipyard and the game draw on the ground has to be where the weapon shoots
  const spots: [string, number, number][] = [['front', 0, 20], ['left', 20, 0], ['right', -20, 0], ['back', 0, -20]];
  for (const hull of HULLS) {
    for (const mount of hull.mounts.filter((m) => !m.turret)) {
      for (const weapon of ['beam', 'stall'].map((id) => yardWeapon(id)!).filter((w) => fits(mount, w))) {
        const gun = toWeapon(mount, weapon, 50);
        const [arc] = ShipModelBuilder.createWeaponArcVisualizer([gun]).children as THREE.Mesh<THREE.RingGeometry>[];
        const { thetaStart, thetaLength } = arc.geometry.parameters;
        const middle = new THREE.Vector3(Math.cos(thetaStart + thetaLength / 2), Math.sin(thetaStart + thetaLength / 2), 0).applyEuler(arc.rotation);
        const drawn = spots.find(([, x, z]) => Math.hypot(middle.x - x / 20, middle.z - z / 20) < 0.01)?.[0];
        const shoots = spots.filter(([, x, z]) => SpaceCombatEngine.isInFiringArc({ x: 0, y: 0, z: 0 }, 0, { x, y: 0, z }, gun.firingArc, gun)).map(([name]) => name).join();
        check(`${zoneShipFor(hull.classId).title}: the ${weapon.id} on the ${mount.id} shoots where its arc is drawn`, drawn === shoots, { drawn, shoots });
      }
    }
  }
}

console.log(failed ? `${failed} failed` : 'all fine');
if (failed) process.exitCode = 1;
