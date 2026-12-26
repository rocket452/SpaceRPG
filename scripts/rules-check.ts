/**
 * Quick checks of rules that a fight simulation does not show when they break. Ends with an error if one fails.
 *
 *   npx tsx scripts/rules-check.ts
 */
import { noJump, runJump } from '../src/game/jumpDrive';
import * as THREE from 'three';
import { SpaceCombatEngine } from '../src/game/spaceCombatEngine';
import { HuntingZoneController } from '../src/game/zone/HuntingZoneController';
import { HERO, TRACKS, canRaise, learn, raise, xpToNext } from '../src/game/war/heroes';
import { ITEMS, ROOM } from '../src/game/war/items';
import { nearRock, nextTurn, rockGap, walled, wayLength } from '../src/game/war/belts';
import { CAMPS_OF_WAR, COLOSSUS, WILD } from '../src/game/war/campData';
import { FANG_CAMPS, FANG_MOONS } from '../src/game/war/twinFangs';
import { MUSTER } from '../src/game/war/Commander';
import { CORONA } from '../src/game/war/corona';
import { HALBERD } from '../src/game/war/halberd';
import { PIVOT } from '../src/game/war/pivot';
import { courseOf, whyNoMissile } from '../src/game/war/missiles';
import { MASON } from '../src/game/war/mason';
import { HARROW, type Harrow, LANCE } from '../src/game/war/harrow';
import { MAGPIE, type Magpie } from '../src/game/war/magpie';
import { followers, rallyRest } from '../src/game/war/rally';
import { RAMPART, type Rampart } from '../src/game/war/rampart';
import { FIGHTERS, WAR_SHIPS } from '../src/game/war/warShips';
import { HELP, patientFor } from '../src/game/war/support';
import { WarController } from '../src/game/war/WarController';
import { HollowSunRaid } from '../src/game/hollowSun/HollowSunRaid';
import { CRAFT, HOME, MOONS, SIDES_OF_WAR, SITES, WAR, WAR_SIZES } from '../src/game/war/warData';
import { PART_TUNING, PARTS, POINTS, runParts } from '../src/game/zone/parts';
import { DISABLES, GUNS, HULLS, playerShip } from '../src/game/zone/hulls';
import { acquire, fitModule, type FitIds, fitOf, missing, moduleOf, MODULES, owns, SLOTS, SPARE, STANDARD } from '../src/game/zone/modules';
import { rollRewards, takeReward } from '../src/game/raid/raidRewards';
import { MOBS, type MobKind, ZONE_SHIPS, type ZoneShip, zoneShipFor } from '../src/game/zone/zoneData';
import { burnOut, drifting } from '../src/game/zone/zoneShips';
import { createWeaponArcs } from '../src/fx/weaponArcs';
import { LOADOUTS } from '../src/game/duel/duelData';
import { guideOf } from '../src/components/guideTexts';
import { gunColor, gunsOf } from '../src/game/gunOrder';
import { loadProgress, newProgress, saveProgress } from '../src/game/zone/zoneProgress';
import { SIDES } from '../src/game/shieldRecharge';
import { flightOf } from '../src/game/flight';
import { ShipFlightController } from '../src/game/ShipFlightController';
import type { ShieldArcKey, ShipEntity, Weapon } from '../src/types';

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
}

{
  // The ships of Haven Reach: every torpedo knocks out its own part, and guns none
  const flown = (classId: string, lineup = 'mender') => {
    const zone = new HuntingZoneController(newProgress(classId), { classId, lineup, count: 1 });
    const engine = zone.createEngine();
    const foe = zone.mobs[0];
    engine.player.targetId = foe.id;
    foe.hull = foe.maxHull = 5000;
    return { zone, engine, foe };
  };
  const strike = (engine: SpaceCombatEngine, foe: ShipEntity, side: ShieldArcKey, type: string, damage = 150) => engine.applyDamage(engine.player, foe, damage, type, outside(foe, side));
  for (const { classId, title } of ZONE_SHIPS) {
    const { engine, foe } = flown(classId);
    const guns = engine.player.weapons.filter((w) => w.mountAt);
    const tubes = guns.filter((w) => w.disables);
    check(`${title}: one torpedo, a turret, and every gun of its design`, tubes.length === 1 && guns.filter((w) => w.arcAngleDegrees === 360).length === 1 && guns.map((w) => w.model).join() === HULLS[classId].map((m) => m.gun).join(), guns.map((w) => w.id));
    const { type, disables } = tubes[0];
    const { parts } = foe.mob!;
    const before = foe.shields.port.current;
    strike(engine, foe, 'port', type);
    check(`${title}: a shield stops nearly all of its torpedo`, foe.hull === 5000 && foe.shields.port.current < before && foe.shields.port.current > before - 20, [foe.hull, foe.shields.port]);
    check(`${title}: and it knocks nothing out`, PARTS.every((part) => !parts.down[part]), parts.down);
    foe.shields.port.current = 0;
    strike(engine, foe, 'port', type);
    check(`${title}: on the bare hull it does good damage`, foe.hull < 5000 - 120, foe.hull);
    check(`${title}: and knocks out the ${disables}, nothing else`, PARTS.every((part) => parts.down[part] > 0 === (part === disables)), parts.down);
    parts.down[disables!] = 1;
    foe.shields.port.current = 0;
    strike(engine, foe, 'port', type);
    check(`${title}: every hit does it again`, parts.down[disables!] === PART_TUNING.down, parts.down);
  }
  check('each ship knocks out something else', new Set(Object.values(HULLS).flat().map((m) => GUNS[m.gun].disables).filter(Boolean)).size === 3 && Object.keys(DISABLES).length === 3);
  check('the other captains keep the guns of their class', ZONE_SHIPS.every((ship) => !ship.guns && !!playerShip(ship.classId).guns));
  {
    const { zone, engine, foe } = flown('sanctuary_support');
    const before = left(foe);
    foe.shields.port.current = 0;
    strike(engine, foe, 'port', 'drain_torpedo', 1);
    check('knocked-out shields are gone on all sides', left(foe).every((v) => v === 0), left(foe));
    foe.mob!.parts.down.shields = 0.01;
    runParts(foe, 0.02);
    check('and come back as they were', SIDES.every((side, i) => foe.shields[side].current === (side === 'port' ? 0 : before[i])), left(foe));
    zone.time += 5;
    strike(engine, foe, 'port', 'heavy_cannon', 20);
    check('the guns of a pilot knock nothing out', PARTS.every((part) => !foe.mob!.parts.down[part]), foe.mob!.parts.down);
  }
  {
    const { engine, foe } = flown('sanctuary_support', 'skiff');
    burnOut(foe, 1);
    strike(engine, foe, 'back', 'drain_torpedo', 1);
    drifting(foe, 1.1);
    check('shields stay out when the enemy recovers from its own mistake', left(foe).every((v) => v === 0), left(foe));
    foe.mob!.parts.down.shields = 0.01;
    runParts(foe, 0.02);
    check('and are back after that', foe.shields.front.current > 0 && foe.shields.back.current === 0, left(foe));
  }
  {
    const { zone, engine, foe } = flown('vanguard_brawler');
    Object.assign(engine.player.position, { x: foe.position.x, z: foe.position.z - 30 });
    engine.player.rotation.y = 0;
    foe.rotation.y = Math.PI;
    const fired = () => engine.player.weapons.filter((w) => w.currentCooldown > 0).map((w) => w.id).join();
    zone.fire(engine);
    check('the key for all guns saves a torpedo from a shield', fired() === 'turret_beam', fired());
    zone.fire(engine, 1);
    check('its own key fires it anyway', fired() === 'bow_stall,turret_beam', fired());
  }
}

{
  // Every gun has an arc of its own on the ground, in the colour of its button, and exactly where it shoots
  (globalThis as any).document ??= { createElement: () => ({ getContext: () => ({ strokeText() {}, fillText() {} }) }) };
  const flown: [string, Weapon[]][] = [
    ...ZONE_SHIPS.map((s): [string, Weapon[]] => [`Haven Reach, ${s.title}`, playerShip(s.classId).guns!]),
    ...WAR_SHIPS.map((s): [string, Weapon[]] => [`Glass Moons, ${s.title}`, new WarController(s.classId, 'even').player.ship.weapons]),
    ...Object.values(LOADOUTS).map((l): [string, Weapon[]] => [`duel, ${l.name}`, l.weapons]),
  ];
  for (const [name, weapons] of flown) {
    const guns = gunsOf(weapons);
    const fields = guns.reduce((sum, { weapon }) => sum + (weapon.firingArc === 'broadside' ? 2 : 1), 0); // one gun can cover both sides
    const inner = guns.some(({ weapon }) => weapon.bends) ? 1 : 0; // where missiles are too close
    const drawn = createWeaponArcs(weapons, 5.5, true).children.filter((c) => c.userData.gun !== undefined);
    const arcs = drawn.filter((c) => !c.userData.number) as THREE.Mesh<THREE.RingGeometry>[];
    check(`${name}: an arc for each gun, and a number if there are several`, arcs.length === fields + inner && drawn.length - arcs.length === (guns.length > 1 ? fields : 0), [arcs.length, drawn.length]);
    check(`${name}: each in the colour of its button, and no two the same`, guns.every(({ index }, i) => arcs.find((a) => a.userData.gun === index)!.userData.baseColor === new THREE.Color(gunColor(i)).getHex()) && new Set(arcs.map((a) => a.userData.baseColor)).size === guns.length);
    const wrong = guns.filter(({ weapon, index }) => {
      const parts = arcs.filter((a) => a.userData.gun === index).map((a) => a.geometry.parameters);
      return Array.from({ length: 72 }, (_, i) => ((i + 0.4) * Math.PI) / 36).some((way) => { // never on the edge of an arc. Seen from the bow, +X is on the left
        const at = new THREE.Vector3(Math.sin(way), 0, Math.cos(way));
        const flat = at.clone().applyEuler(new THREE.Euler(Math.PI / 2, 0, 0)); // back into the plane that it was drawn in
        const inside = parts.some(({ thetaStart, thetaLength }) => ((Math.atan2(flat.y, flat.x) - thetaStart + 8 * Math.PI) % (2 * Math.PI)) < thetaLength);
        return inside !== SpaceCombatEngine.isInFiringArc({ x: 0, y: 0, z: 0 }, 0, { x: at.x * 20, y: 0, z: at.z * 20 }, weapon.firingArc, weapon);
      });
    });
    check(`${name}: exactly where they shoot`, !wrong.length, wrong.map(({ weapon }) => weapon.id));
  }
}

{
  // The pause screen explains every ship: all its guns as they are on the buttons, and what its keys do
  const engines: [string, SpaceCombatEngine][] = [
    ...WAR_SHIPS.map((s): [string, SpaceCombatEngine] => [`Glass Moons, ${s.title}`, new WarController(s.classId, 'even').createEngine()]),
    ...ZONE_SHIPS.map((s): [string, SpaceCombatEngine] => [`Haven Reach, ${s.title}`, new HuntingZoneController(newProgress(s.classId)).createEngine()]),
  ];
  for (const [name, engine] of engines) {
    const { guns, skills, keys, about } = guideOf(engine);
    const mine = gunsOf(engine.player.weapons);
    check(`${name}: the guide has all its guns and abilities`, guns.length === mine.length && guns.every((g, i) => g.color === gunColor(i) && g.damage > 0 && g.range === Math.round(mine[i].weapon.range))
      && skills.length >= (/Halberd|Corona|Pivot/.test(name) ? 1 : 2) && [...skills.map((s) => s.text), about].every((text) => text && !/undefined|NaN/.test(text)) && new Set(keys.map(([k]) => k)).size === keys.length, skills.filter((s) => !s.text || /undefined|NaN/.test(s.text)));
  }
}

{
  // The first parts come early, and one that is there already becomes money
  const progress = newProgress('vector_dragoon');
  const zone = new HuntingZoneController(progress);
  const engine = zone.createEngine();
  const drops: number[] = [];
  const luck = Math.random;
  zone.mobs.filter((m) => !m.isDestroyed).slice(0, 9).forEach((m) => {
    const before = zone.loot.filter((pod) => pod.part).length;
    Math.random = () => 0.999; // no lucky ones in between
    engine.applyDamage(engine.player, m, 99999, 'phaser_beam', { ...engine.player.position });
    Math.random = luck;
    if (zone.loot.filter((pod) => pod.part).length > before) drops.push(progress.kills);
  });
  check('the second and the eighth kill leave a part for the slots', drops.join() === '2,8', drops);
  check('one that the pilot does not have', zone.loot.filter((pod) => pod.part).every(({ part }) => !owns(progress, part!)));
  const { credits } = progress;
  progress.modules = [];
  (zone as any).unpack(moduleOf('spite'));
  check('a new one belongs to the pilot', progress.modules.join() === 'spite' && progress.credits === credits, progress.modules);
  (zone as any).unpack(moduleOf('spite'));
  check('a second one becomes credits', progress.modules.join() === 'spite' && progress.credits === credits + SPARE, progress.credits);
  const { player } = zone;
  zone.update(1 / 60, engine);
  check('parts are sold at the outpost', player.safe && zone.canBuy);
  player.ship.position.x += 200;
  zone.update(1 / 60, engine);
  check('and nowhere else', !player.safe && !zone.canBuy);
  player.calm = false;
  check('nothing can be changed in a fight', !zone.canRefit);
}
{
  // Parts for the slots: another way to fly, never simply a better one
  const special = MODULES.filter((m) => m !== STANDARD[m.slot]);
  check('every part gives something and costs something', special.every((m) => m.gives && m.costs));
  check('and is either sold or built, for one price for all', special.every((m) => !!m.price !== !!m.built) && new Set(special.filter((m) => m.price).map((m) => m.price)).size === 1);
  check('every kind of enemy has two that are built from the same amount of what it leaves', (Object.keys(MOBS) as MobKind[]).every((kind) => {
    const own = special.filter((m) => m.built?.from === kind);
    return own.length === 2 && own[0].built!.count === own[1].built!.count;
  }));
  check('and every slot has something to buy and something to build', SLOTS.every((slot) => special.filter((m) => m.slot === slot && m.price).length === 3 && special.filter((m) => m.slot === slot && m.built).length === 3));

  const progress = { ...newProgress('vanguard_brawler'), level: 3 };
  const [gyro, sprint, prow] = ['gyro', 'sprint', 'prow'].map((id) => moduleOf(id)!);
  check('nothing comes without paying', !acquire(progress, gyro) && !acquire(progress, sprint) && !fitModule(progress, gyro) && fitOf(progress).engine === STANDARD.engine && !!missing(progress, sprint));
  progress.credits = 700;
  progress.materials.skiff = 9;
  check('one is bought with credits', acquire(progress, gyro) && progress.credits === 400 && !acquire(progress, gyro) && progress.credits === 400, progress.credits);
  check('another one is built from materials', acquire(progress, sprint) && progress.materials.skiff === 1 && progress.credits === 400, progress.materials);
  acquire(progress, prow);
  const zone = new HuntingZoneController(progress);
  zone.createEngine();
  const { ship } = zone.player;
  const usual = { turn: ship.shipClass.turnRate, front: ship.shields.front.max, back: ship.shields.back.max };
  ship.shields.front.current = usual.front / 2;
  fitModule(progress, gyro);
  fitModule(progress, prow);
  zone.refit();
  check('a Gyro drive turns faster and flies slower', ship.shipClass.turnRate > usual.turn * 1.3 && ship.shipClass.maxSpeed < 10 && zone.player.speed === ship.shipClass.maxSpeed, ship.shipClass.turnRate);
  check('a Prow shield is strong in front and weak behind', Math.abs(ship.shields.front.max - usual.front * 1.5) < 1 && Math.abs(ship.shields.back.max - usual.back * 0.4) < 1, ship.shields);
  check('changing it does not repair a side', Math.abs(ship.shields.front.current / ship.shields.front.max - 0.5) < 0.01, ship.shields.front);
  progress.classId = 'vector_dragoon';
  check('every hull has its own slots', fitOf(progress).engine === STANDARD.engine && fitModule(progress, sprint) && fitOf(progress).engine === sprint);
  progress.classId = 'vanguard_brawler';
  check('and the others keep theirs', fitOf(progress).engine === gyro && fitOf(progress).shield === prow);
  fitModule(progress, STANDARD.engine);
  fitModule(progress, STANDARD.shield);
  zone.refit();
  check('the standard ones bring everything back', ship.shipClass.turnRate === usual.turn && ship.shields.front.max === usual.front && ship.shields.back.max === usual.back && ship.shipClass.maxSpeed === 10);
}
{
  // What they do in flight and in a fight
  const fly = (classId: string, fit: FitIds) => {
    const zone = new HuntingZoneController(newProgress(classId), { classId, fit, lineup: 'skiff', count: 1 });
    const engine = zone.createEngine();
    const run = (seconds: number, each?: () => void) => { for (let t = 0; t < seconds; t += 1 / 60) { each?.(); engine.update(1 / 60); } };
    // The enemy stays out of it
    Object.assign(zone.mobs[0].position, { x: 0, z: 150 });
    Object.assign(engine.player.position, { x: 0, z: 0 });
    engine.player.rotation.y = 0;
    return { zone, engine, me: engine.player, foe: zone.mobs[0], run };
  };
  for (const classId of ['vanguard_brawler', 'vector_dragoon']) {
    const { engine, me, run } = fly(classId, { engine: 'sidestep' });
    engine.helm.turn = 1;
    engine.boost();
    engine.helm.turn = 0;
    run(1.5);
    check(`a Sidestep drive jumps 15 m to the left (${me.shipClass.name})`, Math.abs(me.position.x - 15) < 1 && Math.abs(me.position.z) < 1, me.position);
    engine.boost();
    run(1);
    check('and not again before it is ready', Math.abs(me.position.x - 15) < 1, me.position);
  }
  const reverse = (engineId: string) => {
    const { engine, me, run } = fly('vanguard_brawler', { engine: engineId });
    engine.helm.push = -1;
    run(12);
    return -me.speed;
  };
  const [slow, fast] = [reverse('engine'), reverse('tug')];
  check('a Tug drive flies backwards much faster', slow > 2 && slow < 3.2 && fast > 6.5, [slow, fast]);

  const wake = fly('vanguard_brawler', { engine: 'ember' });
  wake.foe.position.z = 3;
  wake.engine.boost();
  const { hull } = wake.foe;
  wake.run(0.6, () => { wake.foe.mob!.mode = 'idle'; Object.assign(wake.foe.position, { x: 0, z: 3 }); });
  check('the fire of an Ember drive spares whoever is not in the fight', wake.zone.modules.fires.length > 0 && wake.foe.hull === hull, wake.foe.hull);
  wake.foe.shields = { front: { current: 0, max: 98 }, back: { current: 0, max: 98 }, port: { current: 0, max: 98 }, starboard: { current: 0, max: 98 } };
  wake.run(1.2, () => { Object.assign(wake.foe.mob!, { mode: 'fight', prey: wake.me.id, attackIn: 9 }); Object.assign(wake.foe.position, { x: 0, z: 3 }); });
  check('and burns whoever is', wake.foe.hull < hull, wake.foe.hull);
  wake.run(12);
  check('it goes out', wake.zone.modules.fires.length === 0);

  const powder = fly('vanguard_brawler', { shield: 'powder' });
  Object.assign(powder.foe.position, { x: 0, z: 15 });
  powder.zone.provoke(powder.foe, powder.zone.player, 1);
  powder.run(0.05);
  const all = () => powder.foe.hull + powder.zone.shieldOf(powder.foe);
  const full = all();
  powder.engine.applyDamage(powder.foe, powder.me, 400, 'mob_blast');
  powder.run(0.1);
  const after = all();
  check('a side of a Powder shield that breaks hurts the enemy', after < full - 40, [full, after]);
  powder.engine.applyDamage({ ...powder.foe, position: { x: 15, y: 0, z: 0 } }, powder.me, 400, 'mob_blast');
  powder.run(0.1);
  check('but not twice in a row', all() === after && powder.me.shields.port.current < 1, [after, all()]);

  {
    const { zone, engine, me, run } = fly('vanguard_brawler', {});
    // Somebody is after the ship, or it repairs itself
    zone.mobs[0].isDestroyed = false;
    const calm = () => (zone.player.lastHit = 1e9);
    calm();
    const { max } = me.shields.front;
    const sum = () => SIDES.reduce((all, side) => all + me.shields[side].current, 0);
    SIDES.forEach((side) => (me.shields[side].current = max * 0.8));
    me.shields.front.current = 0;
    const start = sum();
    run(5);
    check('a side gets back less than one part in a hundred per second by itself', me.shields.front.current > 0 && sum() - start < max * 0.05, [start, sum()]);
    SIDES.forEach((side) => (me.shields[side].current = max * 0.8));
    me.shields.front.current = 0;
    engine.rechargeSide('front');
    run(5);
    const half = me.shields.front.current;
    check('an arrow key moves strength from the other three sides', half > max * 0.24 && half < max * 0.31 && SIDES.every((side) => side === 'front' || me.shields[side].current < max * 0.75), SIDES.map((s) => me.shields[s].current / max));
    check('and makes none of its own', sum() - max * 2.4 < max * 0.05, [sum() / max]);
    run(4.8);
    check('for 10 seconds', me.recharge!.to === 'front', me.recharge);
    run(0.4);
    check('and no longer', me.recharge!.to === null && me.recharge!.rest > 19, me.recharge);
    engine.rechargeSide('port');
    check('then it needs 20 seconds', me.recharge!.to === null, me.recharge);
    run(20);
    engine.rechargeSide('port');
    run(2);
    engine.rechargeSide('back');
    check('another arrow key only gets what is left of the time', me.recharge!.to === 'back' && me.recharge!.left < 8.1, me.recharge);
    engine.rechargeSide('back');
    check('and the same one again ends it', me.recharge!.to === null, me.recharge);
    me.recharge!.rest = 0;
    SIDES.forEach((side) => (me.shields[side].current = side === 'front' ? max * 0.5 : 0));
    engine.rechargeSide('front');
    run(3);
    check('nothing can be taken from sides that are empty', me.shields.front.current < max * 0.54 && SIDES.every((side) => me.shields[side].current >= 0), SIDES.map((s) => me.shields[s].current / max));
  }

  {
    // The jump: five seconds, and any hit starts it all over
    const { engine, me } = fly('vanguard_brawler', {});
    const jump = noJump();
    const wind = (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) {
        me.waypoint = { x: me.position.x, z: me.position.z + 400 };
        runJump(1 / 60, engine, me, jump, { calm: true, close: () => false, clear: () => true, heard: false });
      }
    };
    wind(4.8);
    check('a jump needs 5 seconds', !jump.running && jump.wound > 4.7, jump);
    me.shields.back.current -= 1;
    wind(0.1);
    check('any damage breaks it off', !jump.running && jump.wound === 0 && jump.broken > 1, jump);
    wind(5);
    check('and it starts from nothing', !jump.running, jump);
    wind(1.6);
    check('then it jumps', jump.running, jump);
  }
  {
    // Stations are hit at their edge, by every gun that points at a part of them
    const war = new WarController('vanguard_brawler', 'even');
    const engine = war.createEngine();
    const me = engine.player;
    const [bow, left, right] = me.weapons;
    const command = war.crafts.cinder.find((s) => s.craft!.kind === 'command')!;
    const { x, z } = command.position;
    const [edge, core] = WAR_SIZES.war_command;
    const at = (far: number, turn: number) => {
      Object.assign(me.position, { x, z: z - far });
      me.rotation.y = turn;
      return (w: typeof bow) => SpaceCombatEngine.aimAt(me, w, command);
    };
    check('a gun reaches a station at its edge', !!at(edge + bow.range - 1, 0)(bow) && !at(edge + bow.range + 1, 0)(bow));
    check('an arc that covers a side of it is enough', !!at(60, 0.75)(bow) && !at(60, 1.1)(bow));
    const hit = at(60, 0.75)(bow)!;
    check('and the shot goes to that side', hit.x - x > 4 && Math.hypot(hit.x - x, hit.z - z) < core, hit);
    check('the guns on the other side do not fire', !!at(60, -0.6)(left) && !at(60, -0.6)(right));
    for (const far of [40, 60, 85]) for (let turn = 0; turn < 6.28; turn += 0.13) {
      const aims = at(far, turn);
      const spot = me.weapons.map(aims).find(Boolean);
      if (!spot) continue;
      const off = Math.hypot(spot.x - x, spot.z - z);
      if (off > core) check('aims past it', false, { far, turn, off });
    }
    at(edge + bow.range - 2, 0);
    me.team = 'alpha';
    const before = Object.values(command.shields).reduce((sum, s) => sum + s.current, 0);
    check('the shot is fired and lands', engine.fireWeapon(me, 0, command) && Object.values(command.shields).reduce((sum, s) => sum + s.current, 0) < before);
  }
  {
    // No hull mends itself, except where ships dock
    const zone = new HuntingZoneController(newProgress('vanguard_brawler'));
    const engine = zone.createEngine();
    zone.mobs.forEach((m) => { m.isDestroyed = true; Object.assign(m.mob!, { mode: 'dead', timer: 1e9 }); });
    const me = engine.player;
    Object.assign(me.position, { x: 0, z: 140 });
    me.hull = me.maxHull / 2;
    SIDES.forEach((side) => (me.shields[side].current = 0));
    for (let t = 0; t < 20; t += 1 / 30) engine.update(1 / 30);
    const share = me.shields.front.current / me.shields.front.max;
    check('a hull does not repair itself out in the Reach', me.hull === me.maxHull / 2, me.hull / me.maxHull);
    check('and shields come back slowly there', share > 0.15 && share < 0.35, share);
    Object.assign(me.position, { x: 0, z: 40 });
    for (let t = 0; t < 4; t += 1 / 30) engine.update(1 / 30);
    check('the outpost repairs it', me.hull === me.maxHull, me.hull / me.maxHull);
  }

  const mirror = fly('vanguard_brawler', { shield: 'mirror' });
  Object.assign(mirror.foe.position, { x: 0, z: 15 });
  mirror.zone.provoke(mirror.foe, mirror.zone.player, 1);
  mirror.run(0.05);
  const health = () => mirror.foe.hull + mirror.zone.shieldOf(mirror.foe);
  const before = health();
  mirror.engine.applyDamage(mirror.foe, mirror.me, 40, 'mob_blast');
  mirror.run(0.05);
  const without = health();
  mirror.engine.rechargeSide('front');
  mirror.engine.applyDamage(mirror.foe, mirror.me, 40, 'mob_blast');
  mirror.run(0.05);
  check('a Mirror shield throws half of a hit back, only with the picked side', without === before && Math.abs(before - health() - 20) < 3, [before, without, health()]);
  mirror.zone.mobs[0].position.z = 160;
  mirror.zone.player.lastHit = 1e9; // or it repairs itself between fights
  const low = mirror.me.shields.front.current;
  mirror.run(3);
  check('and does not recharge meanwhile', mirror.me.shields.front.current === low, [low, mirror.me.shields.front.current]);

  const gain = (speed: number) => {
    const { zone, me, run } = fly('vector_dragoon', { shield: 'slipstream' });
    zone.player.lastHit = 1e9;
    me.targetSpeed = speed;
    run(3);
    me.shields.back.current = 0;
    run(1);
    return me.shields.back.current;
  };
  const [still, moving] = [gain(0), gain(99)];
  check('a Slipstream shield lives from speed', moving > 8 * still && still > 0, [still, moving]);

  // Coils. Without luck, so that hits can be compared
  const luck = Math.random;
  Math.random = () => 0.5;
  /** A skiff right in front that already fights, with this much on every side. */
  const spar = (fit: FitIds, shield = 0, classId = 'vanguard_brawler') => {
    const all = fly(classId, fit);
    const { engine, zone, me, foe } = all;
    Object.assign(foe.position, { x: 0, z: 15 });
    foe.hull = foe.maxHull = 5000;
    zone.provoke(foe, zone.player, 1);
    SIDES.forEach((side) => (foe.shields[side] = { current: shield, max: 5000 }));
    const left = () => foe.hull + SIDES.reduce((sum, side) => sum + foe.shields[side].current, 0);
    const hit = (weapon = 'phaser_beam', target = foe) => {
      const before = left();
      foe.mob!.vent = 0; // or it takes more after a run that missed
      engine.applyDamage(me, target, 100, weapon, { ...target.position });
      return before - left();
    };
    return { ...all, left, hit };
  };
  const near = (a: number, b: number) => Math.abs(a - b) < Math.max(0.6, b * 0.01);
  const plain = spar({}).hit();
  check('a hit does the same through a shield and to a hull', near(plain, 100) && near(spar({}, 5000).hit(), 100), plain);
  check('a Breach coil is good at a hull and bad at a shield', near(spar({ coil: 'breach' }).hit(), 120) && near(spar({ coil: 'breach' }, 5000).hit(), 70));
  check('and what is left of a hit goes on to the hull at the right rate', near(spar({ coil: 'breach' }, 35).hit(), 35 + 60), spar({ coil: 'breach' }, 35).hit());

  const grudge = spar({ coil: 'grudge' });
  const first = grudge.hit();
  grudge.run(5);
  const second = grudge.hit();
  grudge.run(8);
  const third = grudge.hit();
  check('a Grudge coil hits the same enemy harder and harder', near(first, 80) && second > 95 && second < 110 && near(third, 130), [first, second, third]);
  grudge.hit('splash');
  check('others who only stand close do not matter to it', near(grudge.hit(), 130));
  const pair = new HuntingZoneController(newProgress('vanguard_brawler'), { classId: 'vanguard_brawler', fit: { coil: 'grudge' }, lineup: 'skiff', count: 2 });
  const arena = pair.createEngine();
  const [one, two] = pair.mobs;
  arena.applyDamage(arena.player, one, 10, 'phaser_beam', { ...one.position });
  for (let t = 0; t < 13; t += 1 / 60) pair.update(1 / 60, arena);
  arena.player.targetId = one.id;
  const angry = pair.modules.coilNow();
  arena.applyDamage(arena.player, two, 10, 'phaser_beam', { ...two.position });
  check('but another target does', near(angry!, 0.3) && near(pair.modules.coilNow()!, -0.2), [angry, pair.modules.coilNow()]);

  const wrecker = spar({ coil: 'wrecker' });
  const whole = wrecker.hit();
  wrecker.foe.mob!.parts.down.engines = 9;
  check('a Wrecker coil waits for a part that is out', near(whole, 90) && near(wrecker.hit(), 140), whole);

  const spite = spar({ coil: 'spite' });
  const calmly = spite.hit();
  spite.me.shields.back.current *= 0.45;
  check('a Spite coil waits for a side that is below half', near(calmly, 90) && near(spite.hit(), 135), calmly);

  const torpedo = (coil: string, wait: number) => {
    const { engine, me, foe, run } = spar({ coil });
    const index = me.weapons.findIndex((w) => w.disables);
    run(wait);
    Object.assign(foe.position, { x: 0, z: 25 });
    me.weapons[index].currentCooldown = 0;
    engine.fireWeapon(me, index, foe);
    return engine.projectiles[engine.projectiles.length - 1].damage;
  };
  const [normal, early, late] = [torpedo('coil', 0), torpedo('patient', 0), torpedo('patient', 6)];
  check('a Patient coil makes a gun that waited stronger', near(early / normal, 0.8) && near(late / normal, 1.5), [normal, early, late]);

  for (const coil of ['coil', 'frenzy']) {
    const { zone, engine, me, foe } = spar({ coil });
    me.weapons.forEach((w) => (w.currentCooldown = 3));
    engine.applyDamage(me, foe, 99999, 'phaser_beam', { ...foe.position });
    const ready = zone.guns().every((g) => g.weapon.currentCooldown === 0);
    check(coil === 'frenzy' ? 'a kill makes the guns of a Frenzy coil ready' : 'and only those', foe.isDestroyed && ready === (coil === 'frenzy'));
  }
  const blast = spar({ shield: 'powder', coil: 'spite' });
  blast.run(0.05);
  blast.engine.applyDamage(blast.foe, blast.me, 9999 / 60, 'mob_blast');
  const beforeBlast = blast.left();
  blast.run(0.05);
  check('a coil only counts for guns', near(beforeBlast - blast.left(), 70), beforeBlast - blast.left());

  // Weaves
  const hullOfFit = (weave: string) => fly('vanguard_brawler', { weave }).me;
  const usual = hullOfFit('weave');
  check('weaves change the hull and the weight', near(hullOfFit('plated').maxHull, usual.maxHull * 1.3) && near(hullOfFit('light').maxHull, usual.maxHull * 0.8) && hullOfFit('light').shipClass.mass! < usual.shipClass.mass! * 0.7);
  const after5 = (weave: string) => {
    const { me, engine, run } = fly('vanguard_brawler', { weave });
    engine.helm.push = 1;
    run(4);
    return ShipFlightController.getFlightState(me).linearVelocity.z;
  };
  const speeds = ['light', 'weave', 'plated'].map(after5);
  check('a light ship is quicker to speed up, a heavy one slower', speeds[0] > speeds[1] * 1.15 && speeds[2] < speeds[1] * 0.9, speeds);

  const smashed = (weave: string, marked: boolean) => {
    const { zone, engine, me, foe, run } = spar({ weave });
    foe.mob!.def = { ...foe.mob!.def, cripples: 'engines' };
    SIDES.forEach((side) => (me.shields[side].current = 0));
    zone.player.lastHit = 1e9;
    const { hull } = me;
    if (marked) zone.smash(engine, foe, zone.player, 100);
    else {
      zone.shoot(engine, foe, me, 100, '#fff', 1);
      run(1);
    }
    return { lost: hull - me.hull, out: zone.player.hurt.engines > 0 };
  };
  const [bigUsual, bigBraced, smallUsual, smallBraced] = [smashed('weave', true), smashed('braced', true), smashed('weave', false), smashed('braced', false)];
  check('a Braced weave takes the sting out of announced attacks', near(bigBraced.lost / bigUsual.lost, 0.6) && bigUsual.out && !bigBraced.out, [bigUsual, bigBraced]);
  check('and suffers more from the others', near(smallBraced.lost / smallUsual.lost, 1.2), [smallUsual, smallBraced]);

  const patched = (weave: string) => {
    const { zone, engine, me, run } = fly('vanguard_brawler', { weave });
    zone.player.lastHit = 1e9;
    me.hull = me.maxHull / 2;
    me.shields.front.current = 0;
    run(3);
    return [me.hull / me.maxHull - 0.5, me.shields.front.current];
  };
  const [bare, mended] = [patched('weave'), patched('mending')];
  check('a Mending weave repairs the hull in a fight and slows the shield down', bare[0] === 0 && bare[1] > 2 && mended[0] > 0.025 && near(mended[1], bare[1] / 2), [bare, mended]);

  const seen = (weave: string) => {
    const zone = new HuntingZoneController({ ...newProgress('vanguard_brawler'), fits: { vanguard_brawler: { weave } }, modules: [weave] });
    const engine = zone.createEngine();
    const foe = zone.mobs.find((m) => m.mob!.kind === 'skiff')!;
    zone.mobs.filter((m) => m !== foe).forEach((m) => { m.isDestroyed = true; Object.assign(m.mob!, { mode: 'dead', timer: 1e9 }); });
    zone.pilots.filter((p) => p.captain).forEach((p) => (p.ship.isDestroyed = true));
    Object.assign(foe.mob!, { age: 99, level: 1 });
    Object.assign(engine.player.position, { x: foe.position.x + 25, z: foe.position.z });
    zone.update(1 / 60, engine);
    const noticed = foe.mob!.mode === 'fight';
    Object.assign(foe.mob!, { mode: 'idle' });
    foe.hull = foe.maxHull = 5000;
    SIDES.forEach((side) => (foe.shields[side].current = 0));
    const hit = () => {
      const { hull } = foe;
      engine.applyDamage(engine.player, foe, 100, 'phaser_beam', { ...foe.position });
      return hull - foe.hull;
    };
    const hits = [hit(), hit()];
    for (let t = 0; t < 1.6; t += 1 / 60) zone.update(1 / 60, engine);
    return { noticed, hits: [...hits, hit()] };
  };
  const [loud, quiet] = [seen('weave'), seen('silk')];
  check('enemies notice a Silk weave late', loud.noticed && !quiet.noticed, [loud, quiet]);
  check('and its first shots at one do more', near(loud.hits[0], 100) && near(quiet.hits[0], 150) && near(quiet.hits[1], 150) && near(quiet.hits[2], 100), quiet.hits);

  const { zone: ashes, engine: fire, me: bird, foe: hunter, run: burn } = spar({ weave: 'phoenix' });
  const lose = () => {
    SIDES.forEach((side) => (bird.shields[side].current = 0));
    fire.applyDamage(hunter, bird, 9999, 'mob_blast');
  };
  const hunterHad = hunter.hull;
  lose();
  check('a Phoenix weave saves the ship', !bird.isDestroyed && near(bird.hull / bird.maxHull, 0.35), bird.hull);
  burn(0.05);
  check('and bursts', near(hunterHad - hunter.hull, 70), hunterHad - hunter.hull);
  lose();
  check('once in a fight', bird.isDestroyed);
  bird.isDestroyed = false;
  Object.assign(hunter.mob!, { mode: 'idle', prey: null });
  hunter.position.z = 160;
  ashes.player.lastHit = -99;
  burn(0.1);
  lose();
  check('and again in the next one', !bird.isDestroyed);
  Math.random = luck;
}
{
  // Saves
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
  const old = { ...newProgress('sanctuary_support'), level: 5, credits: 77 };
  store['spacerpg.zone.v1'] = JSON.stringify(old);
  const loaded = loadProgress()!;
  new HuntingZoneController(loaded);
  check('a save loads', loaded?.level === 5 && loaded.credits === 77 && !loaded.traded, loaded);
  // All four slots used to hold gear that only made numbers bigger
  store['spacerpg.zone.v1'] = JSON.stringify({ ...old, credits: 100, materials: { ray: 3, 'no such thing': 2 }, gear: { hull: { slot: 'hull', rarity: 0, bonus: 0.04 }, engine: { slot: 'engine', rarity: 1, bonus: 0.05 }, shield: { slot: 'shield', rarity: 1, bonus: 0.09 } }, fits: { sanctuary_support: { engine: 'gyro', shield: 'gyro' } }, modules: ['nonsense', 'comet', 'comet'] });
  const traded = loadProgress()!;
  check('old gear becomes credits, once', traded.credits === 1000 && traded.traded === 900 && !('gear' in traded), traded);
  saveProgress(traded);
  check('really only once', loadProgress()!.credits === 1000);
  check('slots only hold what fits there and belongs to the pilot', traded.modules.join() === 'comet' && traded.fits.sanctuary_support.engine === 'engine' && traded.fits.sanctuary_support.shield === 'shield' && traded.fits.sanctuary_support.coil === 'coil' && Object.keys(traded.materials).join() === 'ray', traded);
  const prize = rollRewards('normal');
  check('a raid offers two parts that the pilot does not have, or credits', prize.length === 3 && !owns(traded, prize[0].module!) && !owns(traded, prize[1].module!) && prize[0].module !== prize[1].module && prize[2].credits === 250, prize);
  [prize[0], prize[2]].forEach(takeReward);
  const winner = loadProgress()!;
  check('the pilot gets what they chose', winner.modules.includes(prize[0].module!.id) && !winner.modules.includes(prize[1].module!.id) && winner.credits === 1250, winner);
  saveProgress({ ...traded, modules: MODULES.map((m) => m.id) });
  check('only credits for those who have everything', rollRewards('hard').map((r) => r.credits).join() === '350');
  // Weapons used to be found, sold and put on hardpoints
  store['spacerpg.zone.v1'] = JSON.stringify({ ...old, credits: 10, weapons: ['lance.long', 'beam.wide', 'stall.heavy'], fresh: ['beam.wide'], finds: 4, loadouts: { sanctuary_support: { left: 'beam.wide' } }, shop: { stock: ['jam.swift'], until: 50 }, remade: true });
  const sold = loadProgress()!;
  check('the outpost pays for old weapons', sold.credits === 10 + 3 * SPARE && sold.traded === 3 * SPARE, sold.credits);
  check('and nothing else is left of them', ['weapons', 'fresh', 'finds', 'loadouts', 'shop', 'remade'].every((key) => !(key in sold)), Object.keys(sold));
  saveProgress(sold);
  check('it does so once', loadProgress()!.credits === 10 + 3 * SPARE);
  const told = new HuntingZoneController(loadProgress()!);
  told.update(1 / 60, told.createEngine());
  check('and the pilot flies with the guns of the ship', told.player.ship.weapons.filter((w) => w.mountAt).map((w) => w.model).join() === HULLS.sanctuary_support.map((m) => m.gun).join(), told.player.ship.weapons.map((w) => w.model));
}

// ---------------------------------------------------------------- Glass Moons, the war
{
  const war = new WarController('vanguard_brawler', 'even');
  const engine = war.createEngine();
  const me = war.player;
  const kinds = SIDES_OF_WAR.map((side) => war.crafts[side].map((s) => s.craft!.kind).join());
  check('both fleets start with the same ships', kinds[0] === kinds[1] && kinds[0].includes('command'), kinds);
  check('the moons are fair to both', MOONS.every((m) => MOONS.some((o) => Math.hypot(o.x + m.x, o.z + m.z) < 1 && o.radius === m.radius)), MOONS);
  check('every model has a size', Object.values(CRAFT).every((def) => WAR_SIZES[def.model]?.every((n) => n > 0)));
  const zone = new HuntingZoneController(newProgress('vanguard_brawler'));
  // Half a turn at full speed, and then the brakes
  const flight = [me.ship, zone.player.ship].map((ship) => {
    const copy = structuredClone({ ...ship, mob: undefined });
    Object.assign(copy.position, { x: 0, y: 0, z: 0 });
    copy.rotation.y = 0;
    return [1, 1, 0, 0].map((ahead) => {
      copy.targetSpeed = ahead * copy.shipClass.maxSpeed;
      copy.targetAngularVelocity = ahead;
      for (let t = 0; t < 90; t++) ShipFlightController.updateFlightPhysics(copy, 1 / 60);
      return [copy.position.x, copy.position.z, copy.rotation.y, copy.speed].map((n) => n.toFixed(3)).join();
    }).join(' ');
  });
  check('the ship flies like on every other map', flight[0] === flight[1] && !flight[0].startsWith('0.000,0.000'), flight);

  me.credits = 10000;
  ITEMS.slice(0, ROOM + 1).forEach((item) => war.buy(me, item));
  check('a ship holds four items', me.items.length === ROOM && me.credits === 10000 - me.items.reduce((sum, o) => sum + ITEMS.find((i) => i.id === o.id)!.prices[0], 0), me.items);
  me.ship.position.z += 400;
  engine.update(1 / 60);
  check('the shop is only at the base', !war.buy(me, ITEMS[0]) && me.items.every((o) => o.grade === 1), me.items);
  const hull = me.ship.maxHull;
  learn(me, xpToNext(1) + xpToNext(2));
  check('a level makes the ship stronger and gives an upgrade', me.level === 3 && me.points === 3 && me.ship.maxHull > hull, me.points);
  check('a Rally comes by itself at level 3', me.ranks.rally === 1, me.ranks);
  check('an ultimate has to wait', !canRaise(me, 'ultimate') && raise(me, 'passive') && me.points === 2, me.ranks);

  const [friend, foe] = SIDES_OF_WAR.map((side) => war.crafts[side].find((s) => s.craft!.kind === 'miner')!);
  const hurt = (target: ShipEntity) => {
    const before = target.hull + Object.values(target.shields).reduce((sum, arc) => sum + arc.current, 0);
    engine.applyDamage(me.ship, target, 40, 'phaser_beam');
    return before - target.hull - Object.values(target.shields).reduce((sum, arc) => sum + arc.current, 0);
  };
  check('a hero hurts enemies and not friends', hurt(friend) === 0 && hurt(foe) > 20);
  const lost = war.commanders.cinder.lost.miner ?? 0;
  while (!foe.isDestroyed) hurt(foe);
  check('it is paid for the ships it destroys', me.kills === 1 && war.commanders.cinder.lost.miner === lost + 1 && !war.crafts.cinder.includes(foe), me.kills);
  const heart = war.command.cinder!;
  for (let i = 0; i < 6000 && !war.result; i++) {
    me.ship.hull = me.ship.maxHull;
    hurt(heart);
    engine.update(1 / 20);
  }
  check('the war ends with the command station', !!war.result?.won && heart.isDestroyed);
}

// The crystal of a fleet
{
  const war = new WarController('vanguard_brawler', 'even');
  const engine = war.createEngine();
  const fleet = war.commanders.tide;
  let [last, changed, spent] = [0, 0, 0];
  const start = WAR.crystal;
  for (let t = 0; t < 240; t += 1 / 20) {
    engine.update(1 / 20);
    fleet.ledger.filter((e) => e.id > last).forEach((e) => {
      last = e.id;
      changed += e.amount;
      spent += e.amount < 0 ? 1 : 0;
    });
  }
  check('all crystal that a fleet spends is on the list', spent > 8 && Math.abs(start + fleet.mined + changed - fleet.robbed - fleet.crystal) < 0.01, [spent, start + fleet.mined + changed, fleet.crystal]);
  check('every entry says what it was for', fleet.ledger.length > 0 && fleet.ledger.every((e) => e.what.length > 2));
}

// The commander says what the fleet is about to do
{
  let [called, left, expand, spoken, lost] = [0, 0, false, '', false];
  let war!: WarController;
  // Raids on the base can hold up the first attack for minutes, so there is a second and a third war
  for (let i = 0; i < 3 && !(left && expand); i++) {
    war = new WarController('vanguard_brawler', 'even');
    const engine = war.createEngine();
    const fleet = war.commanders.tide;
    [called, left, expand, spoken, lost] = [0, 0, false, '', false];
    let heard = 0;
    for (let t = 0; t < 420 && !(left && expand); t += 1 / 20) {
      engine.update(1 / 20);
      war.messages.filter((m) => m.id > heard).forEach((m) => {
        heard = m.id;
        spoken += `${m.text}\n`;
      });
      if (fleet.muster && !called) {
        called = war.time;
        lost ||= !fleet.intents.some((i) => i.kind === 'attack' && i.soon && i.from);
      }
      if (!fleet.muster && !fleet.army) called = 0;
      if (fleet.army && called && !left) left = war.time - called;
      expand ||= fleet.intents.some((i) => i.kind === 'expand' && !i.soon);
    }
  }
  check('an attack is called before the fleet leaves', left > MUSTER - 1 && left < MUSTER + 2 && !lost && spoken.includes(`in ${MUSTER} seconds`), [left, lost]);
  check('a new refinery is announced and has its mark', expand && /second refinery|We expand to/.test(spoken), spoken);
  check('the enemy keeps its plans to itself', !war.commanders.cinder.intents.length);
}

// Nobody starts where their own fleet is about to build
for (const [shipId, twinFangs] of [['vanguard_brawler', false], ['works_mason', false], ['vanguard_brawler', true]] as const) {
  const war = new WarController(shipId, 'even', { twinFangs });
  war.createEngine();
  const room = war.heroes.map(({ ship, side }) => Math.min(
    ...Object.entries(SITES).flatMap(([kind, list]) => list.map((at) => {
      const spot = war.commanders[side].spot(at);
      return Math.hypot(spot.x - ship.position.x, spot.z - ship.position.z) - CRAFT[kind as keyof typeof SITES].room;
    })),
    ...war.crafts[side].map((s) => Math.hypot(s.position.x - ship.position.x, s.position.z - ship.position.z) - s.craft!.def.room),
  ));
  check(`${twinFangs ? 'Twin Fangs' : 'Glass Moons'}, ${war.player.setup.title}: every captain starts beside the building sites`, room[0] > 10 && room.every((r) => r > 7), room);
}
// How the war begins: the pirates at the second moon, then builder, refinery and miners
for (const shipId of ['vanguard_brawler', 'works_mason']) {
  const war = new WarController(shipId, 'even');
  const engine = war.createEngine();
  const fleet = war.commanders.tide;
  const { opening } = fleet;
  const { player: hero } = war;
  const run = (seconds: number, until = () => false) => {
    for (let t = 0; t < seconds && !until(); t += 1 / 20) engine.update(1 / 20);
  };
  run(1);
  const site = opening!.guards!;
  const far = Math.hypot(hero.ship.position.x - site.def.x, hero.ship.position.z - site.def.z);
  check(`${hero.setup.title}: the first fight is close, and there is an order for it`, site.mobs.length === 3 && far < 125 && far > 80 && hero.docked && !!opening!.card()?.order.includes('Thistle'), [site.mobs.length, far]);
  const builder = fleet.jobs.find((j) => j.moon === 'thistle')?.builder;
  check(`${hero.setup.title}: ${hero.works ? 'the refinery is left to the player' : 'the builder waits until the pirates are gone'}`, hero.works ? !builder && fleet.nextMoon(true)?.def.id !== 'thistle' : !!builder && opening!.holds(builder), builder?.id);
  hero.lastHit = hero.lastShot = -99;
  hero.docked = false;
  [...site.mobs].forEach((m) => {
    m.hull = 1;
    war.hit(hero, m, 900, 'phaser_beam');
  });
  run(1);
  const crystal = fleet.crystal;
  if (hero.works) {
    const { def, rim } = war.moon('thistle');
    Object.assign(hero.ship.position, { x: def.x + rim + 48, z: def.z - 10 });
    ShipFlightController.initFlightState(hero.ship);
    war.callRally();
  }
  const before = hero.credits;
  run(60, () => opening!.step === 'mine');
  const works = war.moon('thistle').refinery;
  check(`${hero.setup.title}: then the refinery is built, and it pays a reward`, opening!.step === 'mine' && works?.craft!.side === 'tide' && hero.credits - before >= 150 && war.time < 60, [opening!.step, war.time, crystal]);
  run(60, () => opening!.step === 'done');
  check(`${hero.setup.title}: the miners that waited there bring the first crystal`, opening!.step === 'done' && war.crafts.tide.filter((s) => s.craft!.kind === 'miner' && s.craft!.works === works).length >= 2, war.time);
}
{
  // Nobody comes: the fleet takes care of the pirates itself
  const war = new WarController('vanguard_brawler', 'even');
  const engine = war.createEngine();
  for (let t = 0; t < 330 && war.commanders.tide.opening!.step === 'clear'; t += 1 / 20) engine.update(1 / 20);
  check('without the hero the fleet clears the pirates later', war.commanders.tide.opening!.step !== 'clear' && war.time > 70, war.time);
}

// A hero leads the fleet
{
  const war = new WarController('vanguard_brawler', 'even');
  const engine = war.createEngine();
  const fleet = war.commanders.tide;
  const { player: hero } = war;
  const run = (seconds: number, until = () => false) => {
    for (let t = 0; t < seconds && !until(); t += 1 / 20) engine.update(1 / 20);
  };
  run(420, () => !!fleet.muster);
  check('everybody has a Rally for the first attack', hero.level < 3 && hero.ranks.rally === 1 && hero.rallyWait === 0 && war.heroes.every((h) => h.side === 'cinder' || h.ranks.rally), hero.ranks);
  Object.assign(hero.ship.position, { x: -420, z: -200 });
  check('a Rally without ships is not lost', !war.callRally() && hero.rallyWait === 0);
  war.join();
  run(40, () => !!fleet.army);
  const middle = () => fleet.army!.centre();
  const away = () => Math.hypot(hero.ship.position.x - middle().x, hero.ship.position.z - middle().z);
  run(25, () => away() < 50);
  const met = away();
  run(8, () => fleet.army?.mode !== 'march');
  check('Join meets the fleet where it is going, and stays with it', met < 60 && !!fleet.army && away() < HERO.rally.reach, [met, fleet.army && away()]);
  const ships = followers(war, hero);
  const mark = war.add('cruiser', 'cinder', { x: hero.ship.position.x + 40, z: hero.ship.position.z }, 0);
  hero.ship.targetId = mark.id;
  check('a Rally reaches the ships that were counted', ships.length >= 3 && war.callRally() && hero.rally > 0 && hero.rallyWait > 25, [ships.length, hero.rallyWait]);
  run(1.2);
  check('they go for the target of the hero', mark.isDestroyed || (fleet.army!.led?.mark === mark && ships.filter((s) => s.craft!.foe === mark).length >= ships.length / 2), ships.map((s) => s.craft!.foe?.id));
  check('few ships need less time until the next Rally', rallyRest(hero, 1) < rallyRest(hero, 5) * 0.6 && rallyRest(hero, 9) === rallyRest(hero, 5));
  hero.ship.waypoint = null;
  hero.joining = true;
  run(1);
  check('Join ends as soon as somebody takes the controls', !hero.joining);
}

// The three ships that only this war has
{
  const arena = (classId: string) => {
    const war = new WarController(classId, 'even');
    const engine = war.createEngine();
    engine.update(1 / 20);
    const { player: hero } = war;
    const put = (ship: ShipEntity, x: number, z: number, heading = 0) => {
      Object.assign(ship.position, { x, z });
      ship.rotation.y = heading;
      ship.speed = ship.targetSpeed = 0;
      ShipFlightController.initFlightState(ship);
    };
    put(hero.ship, -300, -100);
    const foe = (kind: 'cruiser' | 'miner' | 'frigate' | 'turret', x: number, z: number, side: 'tide' | 'cinder' = 'cinder') => war.add(kind, side, { x: x - 300, z: z - 100 }, Math.PI);
    const run = (seconds: number, until = () => false) => {
      for (let t = 0; t < seconds && !until(); t += 1 / 20) engine.update(1 / 20);
    };
    return { war, engine, hero, put, foe, run };
  };
  check('the other maps know nothing of them', WAR_SHIPS.length === 12 && [MAGPIE, HARROW, RAMPART].every((s) => WAR_SHIPS.includes(s) && !ZONE_SHIPS.some((z) => z.classId === s.classId)));
  {
    const { war, hero, put, foe, run } = arena(MAGPIE.classId);
    const magpie = hero.tricks as Magpie;
    const miner = foe('miner', 0, 20);
    miner.craft!.load = 20;
    miner.craft!.order = { do: 'wait', at: { ...miner.position } };
    check('the Magpie takes crystal out of a miner', war.useSkill(war['engine']) && magpie.from === miner, magpie.from?.id);
    run(3, () => !magpie.from);
    check('until it is empty', miner.craft!.load <= 0 && Math.abs(magpie.load - 20) < 0.01, [miner.craft!.load, magpie.load]);
    const works = war.crafts.cinder.find((s) => s.craft!.kind === 'refinery')!;
    put(hero.ship, works.position.x + 30, works.position.z);
    const purse = war.commanders.cinder.crystal;
    magpie.skillLeft = 0;
    war.useSpecial(war['engine']);
    war.useSkill(war['engine']);
    run(2);
    check('out of a refinery too, unseen', magpie.load > 25 && !war.canSee('cinder', hero.ship) && war.commanders.cinder.robbed > 5 && purse > 0, [magpie.load, war.commanders.cinder.robbed]);
    const home = war.crafts.tide.find((s) => s.craft!.kind === 'refinery')!;
    put(hero.ship, home.position.x + 20, home.position.z);
    magpie.from = null;
    const had = war.commanders.tide.mined;
    const load = magpie.load;
    run(1.5);
    check('at home it belongs to the fleet', magpie.load === 0 && war.commanders.tide.mined - had >= load && war.commanders.tide.ledger.some((e) => e.what === 'Stolen by you'), [magpie.load, war.commanders.tide.mined - had, load]);
    const cruiser = foe('cruiser', 0, 0);
    magpie.strike = 5;
    put(cruiser, -300, -100, 0);
    put(hero.ship, -300, -130, 0);
    const behind = magpie.power(cruiser);
    put(hero.ship, -300, -70, Math.PI);
    check('after hiding its hits are harder, most of all from behind', behind > 1.5 && magpie.power(cruiser) > 1.2 && magpie.power(cruiser) < behind, [behind, magpie.power(cruiser)]);
  }
  {
    const { war, hero, foe, run } = arena(HARROW.classId);
    const harrow = hero.tricks as Harrow;
    const [first, second, aside] = [foe('cruiser', 0, 40), foe('cruiser', 0, 80), foe('cruiser', 30, 40)];
    const all = (s: ShipEntity) => s.hull + Object.values(s.shields).reduce((sum, a) => sum + a.current, 0);
    const full = all(first);
    [first, second, aside].forEach((s) => (s.craft!.stalled = 9));
    hero.ship.targetSpeed = 9;
    war.useSkill(war['engine']);
    run(LANCE.charge - 0.3);
    check('the Harrow stands still while it charges', harrow.charging > 0 && Math.hypot(hero.ship.position.x + 300, hero.ship.position.z + 100) < 4, harrow.charging);
    [first, second].forEach((s) => Object.assign(s.position, { x: hero.ship.position.x }));
    const before = all(aside);
    run(0.5);
    check('its lance goes through everybody in line, and nobody else', !harrow.charging && all(first) < full - 150 && all(second) < full - 90 && all(second) > all(first) && all(aside) > before - 60, [all(first), all(second), all(aside), full]);
    const near = foe('frigate', 14, 0);
    const from = Math.hypot(near.position.x - hero.ship.position.x, near.position.z - hero.ship.position.z);
    war.useSpecial(war['engine']);
    run(0.9);
    check('Shove throws ships away', Math.hypot(near.position.x - hero.ship.position.x, near.position.z - hero.ship.position.z) > from + 18, from);
    check('the front of its shield is the strong one', hero.ship.shields.front.max > 2 * hero.ship.shields.back.max);
  }
  {
    const { war, hero, foe, run, put } = arena(RAMPART.classId);
    const rampart = hero.tricks as Rampart;
    const mark = foe('cruiser', 0, 42);
    war.useSkill(war['engine']);
    const behind = foe('cruiser', 0, -8, 'tide');
    put(behind, -300, -108, 0);
    const whole = () => behind.hull + behind.shields.front.current;
    const full = whole();
    behind.craft!.stalled = 9;
    war.discharge(mark, { kind: 'beam', damage: 60, every: 1, reach: 70, points: 'round' }, behind);
    check('the wall of a Rampart stops a beam and throws some of it back', whole() === full && rampart.stopped >= 60 && mark.shields.front.current < mark.shields.front.max, [whole(), full, rampart.stopped]);
    const held = rampart.stopped;
    war.discharge(mark, { kind: 'bolt', damage: 50, every: 1, reach: 70, points: 'round' }, hero.ship);
    run(1.6);
    check('and everything that flies', rampart.stopped >= held + 45, rampart.stopped - held);
    const intact = mark.hull + mark.shields.front.current;
    war.discharge(behind, { kind: 'beam', damage: 40, every: 1, reach: 90, points: 'round' }, mark);
    check('its own side fires out through it', mark.hull + mark.shields.front.current < intact, intact);
    const prey = foe('frigate', 10, 62);
    hero.ship.targetId = prey.id;
    war.useSpecial(war['engine']);
    run(3.2, () => !rampart.prey);
    check('Tow drags an enemy in front of it, where it takes more damage', Math.hypot(prey.position.x - hero.ship.position.x, prey.position.z - hero.ship.position.z) < 22 && prey.craft!.stalled > 1 && war.exposedBy(prey) > 0.1, [prey.position, prey.craft!.stalled]);
  }
}

// Glass Moons carrier commands and deck capacity
{
  const war = new WarController('carrier_osprey', 'even');
  const engine = war.createEngine();
  const hero = war.player, air = hero.air!;
  const ship = hero.ship;
  const target = war.heroes[1].ship;
  const step = (seconds: number) => {
    for (let i = 0; i < seconds * 20; i++) air.update(0.05);
  };
  check('the Osprey is a war-only carrier with two guns', !ZONE_SHIPS.some((s) => s.classId === hero.setup.classId) && ship.weapons.length === 2);
  ship.targetId = war.command.tide!.id;
  check('no friendly fire', !war.useSkill(engine) && ![...air.airborne()].length);
  ship.targetId = target.id;
  check('a target beyond launch range costs nothing', !war.useSpecial(engine) && !war.specialWait());
  Object.assign(ship.position, { x: 410, z: 110 });
  Object.assign(target.position, { x: 410, z: 180 });
  const miner = war.add('miner', 'cinder', { x: 470, z: 110 }, 0);
  check('Alpha and Bravo can deploy together', war.useSkill(engine) && war.useSpecial(engine) && [...air.airborne()].length === 6);
  check('a fresh carrier cannot launch reserves', !war.useUltimate());
  step(3);
  check('drone weapons credit the carrier for damage', hero.dealt > 100 && air.damage > 100, hero.dealt);
  ship.targetId = miner.id;
  const reload = air.alpha.planes[0].reload;
  check('retasking preserves weapon timers and the other order', air.launch('fighters') && air.alpha.target === miner && air.bravo.target === target && air.alpha.planes[0].reload === reload);
  air.recall('bombers');
  step(12);
  check('only Bravo docks', air.bravo.planes.every(p => p.state === 'docked') && air.alpha.planes.every(p => p.state === 'out'));
  ship.targetId = target.id;
  air.beginAim();
  const angle = air.aim!.heading;
  step(1);
  air.releaseAim();
  check('holding Q chooses a different direction', air.bravo.heading > angle + 0.9);
  step(4);
  check('Alpha persists beyond eleven seconds', air.alpha.planes.every(p => p.state === 'out'));
  ship.position.x = 100;
  step(0.1);
  check('leaving command space forces a return', [...air.airborne()].every(p => p.state === 'returning'));
  step(22);
  check('survivors can be repaired and reused', ![...air.airborne()].length && !air.losses && air.alpha.planes.every(p => p.hp === 65 && p.shield === 25));
  const before = air.rebuild;
  check('Advanced Hangars reduce replacement time', raise(hero, 'passive') && air.rebuild < before);
  learn(hero, 1000);
  raise(hero, 'ultimate');
  ship.position.x = 410;
  ship.targetId = target.id;
  check('Swarm Protocol boosts range and deploys six reserves', war.useUltimate() && [...air.airborne()].length === 6 && air.reach === 240 && air.active === 15 && hero.ult.wait === 120 && !war.useUltimate());
  hero.ult.left = 0;
  step(1);
  check('reserves retire without occupying manufacturing bays', air.flights.every(f => f.planes.every(p => !p.reserve)) && !air.queue.length);
  air.launch('fighters');
  (war as unknown as { fall: (hero: unknown, by: unknown) => void }).fall(hero, target);
  check('loss of the carrier clears deployed aircraft', ![...air.airborne()].length && !air.active && hero.ult.wait > 0);
}
{
  const war = new WarController('carrier_osprey', 'even', { twinFangs: true });
  war.createEngine();
  const { ship, air } = war.player;
  Object.assign(ship.position, { x: 410, z: 110 });
  ship.targetId = war.add('flak', 'cinder', { x: 410, z: 135 }, 0).id;
  air!.launch('fighters');
  air!.update(0.05);
  check('flak strips shields before hull', air!.alpha.planes.every(p => p.shield < 25 && p.hp === 65));
  air!.blast(ship.position, 20, 200);
  air!.update(1);
  check('two bays work while the remaining losses wait', air!.queue.length === 4 && air!.queue[0].service === 17 && air!.queue[2].service === 18);
  for (let i = 0; i < 370; i++) air!.update(0.05);
  check('replacements arrive in pairs', air!.queue.length === 2 && air!.alpha.planes.filter(p => p.state === 'docked').length === 2);
  for (let i = 0; i < 370; i++) air!.update(0.05);
  check('replacement is free and the squadron recovers', !air!.queue.length && air!.alpha.planes.every(p => p.hp === 65));
  war.player.credits = 5000;
  for (const id of ['hangars', 'matrix', 'antenna', 'fabricator']) war.buy(war.player, ITEMS.find(i => i.id === id)!);
  air!.update(0.05);
  check('carrier modules use the four standard slots', air!.alpha.planes.length === 6 && air!.alpha.planes[0].shield === 35 && air!.reach === 205 && air!.rebuild < 1 && war.player.items.length === ROOM);
}

/** A ship of the war far from everybody else, and enemies around it. */
const alone = (classId: string) => {
  // Always the same enemy hero, because the wall of a Rampart stops shots
  const war = new WarController(classId, 'even', { rival: 'tactical_kestrel' });
  const engine = war.createEngine();
  const { player: me } = war;
  Object.assign(me.ship.position, { x: -300, z: -100 });
  me.ship.rotation.y = 0;
  me.ship.speed = me.ship.targetSpeed = 0;
  ShipFlightController.initFlightState(me.ship);
  // A battleship 40 m away in this direction, with its nose or its tail to the player
  const at = (way: number) => {
    const foe = war.add('cruiser', 'cinder', { x: -300 + Math.sin(way) * 40, z: -100 + Math.cos(way) * 40 }, way);
    me.ship.targetId = foe.id;
    return foe;
  };
  const reload = () => me.ship.weapons.map((w) => w.currentCooldown > 0);
  const run = (seconds: number) => { for (let t = 0; t < seconds; t += 1 / 20) engine.update(1 / 20); };
  return { war, engine, me, at, reload, run };
};

// Ships only ever fire at their target, on every map: a gun that does not reach it waits and never picks somebody else
{
  const deg = Math.PI / 180;
  const total = (s: ShipEntity) => s.hull + SIDES.reduce((sum, side) => sum + s.shields[side].current, 0);
  {
    const { war, engine, me, at, reload, run } = alone(HALBERD.classId);
    const target = at(0);
    const other = war.add('cruiser', 'cinder', { x: -260, z: -100 }, 0);
    SIDES.forEach((s) => (target.shields[s].current = 200));
    const before = total(other);
    war.fire(engine);
    war.fire(engine, 0);
    check('a gun that only points at another ship does not fire', !reload()[0] && war.guns().every((g) => !g.mark || g.mark === target), reload());
    run(0.1);
    check('and the pilot is told why', war.aim === 'Turn right to aim' || war.aim === 'Turn left to aim', war.aim);
    me.ship.targetId = other.id;
    war.fire(engine);
    check('it does as soon as that ship is the target', reload()[0] && total(other) <= before && war.guns()[0].mark === other, reload());
  }
  {
    const { war, engine, me, at, reload } = alone(HALBERD.classId);
    const foe = at(90 * deg);
    me.ship.targetId = null;
    check('without a target no gun has a mark', war.guns().every((g) => !g.mark));
    war.fire(engine);
    check('a press makes whoever is in the sights the target and fires at it', me.ship.targetId === foe.id && reload()[0], [me.ship.targetId, reload()]);
    const far = alone(HALBERD.classId);
    const away = far.at(180 * deg);
    far.me.ship.targetId = null;
    far.war.fire(far.engine);
    check('out of every arc the press only picks it', far.me.ship.targetId === away.id && !far.reload().includes(true), far.reload());
  }
  {
    // A beam at a ship behind the enemy hero goes past the hero
    const { war, engine, me, at, run } = alone(HALBERD.classId);
    const foe = at(90 * deg);
    const rival = war.rivals[0].ship;
    Object.assign(rival.position, { x: -280, z: -100 });
    const before = [total(rival), total(foe)];
    engine.fireWeapon(me.ship, 0, foe);
    run(0.1);
    check('a beam only hits the ship that it was fired at', total(rival) >= before[0] && total(foe) < before[1], [before, total(rival), total(foe)]);
  }
  {
    // The ships and stations of both fleets
    for (const kind of ['cruiser', 'turret', 'battleship'] as const) {
      const { war, engine } = alone(HALBERD.classId);
      Object.assign(war.player.ship.position, { x: -900, z: -900 });
      const ship = war.add(kind, 'cinder', { x: -300, z: -100 }, 0);
      const crowd = [70, 110, 250, 290].map((way) => war.add('frigate', 'tide', { x: -300 + Math.sin(way * deg) * 24, z: -100 + Math.cos(way * deg) * 24 }, 0));
      let [shots, wrong] = [0, 0];
      const { discharge } = war;
      war.discharge = (from, gun, foe) => {
        if (from === ship) {
          shots++;
          if (foe !== ship.craft!.foe) wrong++;
        }
        discharge.call(war, from, gun, foe);
      };
      for (let t = 0; t < 12; t += 1 / 20) {
        crowd.forEach((s) => Object.assign(s, { hull: s.maxHull, isDestroyed: false }));
        ship.hull = ship.maxHull;
        engine.update(1 / 20);
      }
      check(`a ${CRAFT[kind].name} among four enemies only fires at its target`, shots > 2 && wrong === 0, { shots, wrong });
    }
  }
  {
    const zone = new HuntingZoneController(newProgress('vanguard_brawler'), { classId: 'vanguard_brawler', lineup: 'skiffs', count: 2 });
    const engine = zone.createEngine();
    const { ship } = zone.player;
    const [target, other] = zone.mobs;
    Object.assign(ship.position, { x: 0, z: 0 });
    ship.rotation.y = 0;
    // One right ahead and too far away, the other one close on the left
    Object.assign(target.position, { x: 0, z: 140 });
    Object.assign(other.position, { x: 25, z: 0 });
    [target, other].forEach((m) => Object.assign(m.mob!, { mode: 'fight', prey: ship.id }));
    ship.targetId = target.id;
    zone.fire(engine);
    check('Haven Reach: nor does it fire at a mob that is not the target', ship.weapons.every((w) => w.currentCooldown <= 0) && zone.guns().every((g) => !g.mark), ship.weapons.map((w) => w.currentCooldown));
    ship.targetId = null;
    zone.fire(engine);
    check('without a target it takes the one that attacks and is in the sights', ship.targetId === other.id && ship.weapons.some((w) => w.currentCooldown > 0), ship.targetId);
  }
  {
    const raid = new HollowSunRaid('dps', 'normal');
    raid.createEngine();
    const { player, boss, minions } = raid;
    (raid as { stage: string }).stage = 'fight';
    Object.assign(player.ship.position, { x: 0, z: 45 });
    const [near, next] = minions;
    [near, next].forEach((m, i) => {
      m.flying = true;
      m.ship.isDestroyed = false;
      Object.assign(m.ship.position, { x: 6 + i * 8, z: 45 });
    });
    check('in the raids the guns fire at the boss, even with a mote beside the ship', raid.gunTarget(player) === boss, raid.gunTarget(player)?.id);
    raid.cycle();
    check('Tab aims them at the nearest mote', raid.gunTarget(player) === near.ship);
    raid.cycle();
    const second = raid.gunTarget(player) === next.ship;
    raid.cycle();
    check('then at the next one, and then at the boss again', second && raid.gunTarget(player) === boss);
    raid.choose(next.ship.id);
    Object.assign(next.ship.position, { x: 200, z: 45 });
    check('and they wait while a picked mote is out of reach', raid.gunTarget(player) === null);
  }
}

// The Halberd has two weapons and nothing else: one beam for shields on both sides, one torpedo for hulls ahead
{
  const fresh = () => alone(HALBERD.classId);
  check('nobody else flies the Halberd', !FIGHTERS.includes(HALBERD) && new WarController(HALBERD.classId, 'even', { twinFangs: true }).player.setup !== HALBERD);
  const deg = Math.PI / 180;
  const reach = [0, 20, 25, 42, 48, 90, 132, 138, 180, -20, -25, -42, -48, -90, -132, -138].map((way) => {
    const { war, at } = fresh();
    at(way * deg);
    return `${way}:${war.guns().map((g) => (g.mark ? g.weapon.name[0] : '')).join('')}`;
  }).join(' ');
  check('its beam covers 90 degrees on each side, its torpedo 45 ahead', reach === '0:B 20:B 25: 42: 48:S 90:S 132:S 138: 180: -20:B -25: -42: -48:S -90:S -132:S -138:', reach);
  for (const way of [90, -90]) {
    const { war, engine, at, reload, run } = fresh();
    const foe = at(way * deg);
    foe.shields.back.current = foe.shields.back.max = 300;
    const [hull, shield] = [foe.hull, 300];
    war.fire(engine);
    check('one beam for both sides, with one reload', reload().join() === 'true,false', reload());
    const [beam] = engine.beamEffects;
    check('it leaves the barrel on that side', !!beam && Math.sign(beam.sourcePos.x + 300) === Math.sign(way) && Math.abs(beam.sourcePos.x + 300) > 2, beam?.sourcePos);
    run(1.5);
    const off = shield - foe.shields.back.current;
    check('it takes a lot of the shield', off > 200 && off < 290 && foe.hull === hull, { off, hull: foe.hull });
  }
  const shot = (way: number, open: boolean, which?: number) => {
    const { war, engine, at, reload, run } = fresh();
    const foe = at(way * deg);
    foe.hull = foe.maxHull = 3000;
    SIDES.forEach((s) => (foe.shields[s].current = foe.shields[s].max = open ? 0 : 200));
    const before = SIDES.reduce((sum, s) => sum + foe.shields[s].current, 0);
    war.fire(engine, which);
    const fired = reload();
    run(2.6);
    return { fired: fired.join(), hull: 3000 - foe.hull, shield: before - SIDES.reduce((sum, s) => sum + foe.shields[s].current, 0), parts: foe };
  };
  const saved = shot(0, false);
  check('Space saves the torpedo from a shield', saved.fired === 'false,false' && !saved.hull, saved.fired);
  const forced = shot(0, false, 1);
  check('2 fires it anyway, and the shield stops nearly all of it', forced.fired === 'false,true' && forced.hull === 0 && forced.shield > 30 && forced.shield < 75, [forced.fired, forced.hull, forced.shield]);
  const bare = shot(0, true);
  check('its torpedo is quick', HALBERD.guns!.some((w) => w.guided?.speed === 60));
  check('it breaks a bare hull', bare.fired === 'false,true' && bare.hull > 420, [bare.fired, bare.hull]);
  {
    const { war, at } = fresh();
    const foe = at(0);
    const held = (left: number) => { SIDES.forEach((s) => (foe.shields[s].current = left)); return war.guns()[1].held; };
    check('the last sparks of a shield do not hold the torpedo back', !held(3) && !!held(20));
  }
  const side = shot(90, true);
  check('the beam hardly hurts a hull', side.hull > 45 && side.hull < 80, side.hull);
  {
    const { war, engine, me, run } = fresh();
    learn(me, 1000);
    me.credits = 5000;
    check('levels make it stronger without points', me.level > 5 && me.points === 0 && me.ship.maxHull > HALBERD.hull && TRACKS.every((t) => !canRaise(me, t)), [me.level, me.points]);
    check('E, Q and F do nothing', !war.useSkill(engine) && !war.useSpecial(engine) && !war.useUltimate() && war.skillWait() === 0 && war.specialWait() === 0);
    run(5);
  }
}

// The Corona turns best of all, fires bursts ahead and leaves its torpedo behind
{
  const fresh = () => alone(CORONA.classId);
  const deg = Math.PI / 180;
  const reach = [0, 20, 25, 90, 155, 160, 180, -20, -25, -90, -155, -160].map((way) => {
    const { war, at } = fresh();
    at(way * deg);
    return `${way}:${war.guns().map((g) => (g.mark ? g.weapon.name[0] : '')).join('')}`;
  }).join(' ');
  check('the Corona: its cannon covers 45 degrees ahead, its torpedo 45 behind', reach === '0:B 20:B 25: 90: 155: 160:A 180:A -20:B -25: -90: -155: -160:A', reach);
  const turning = (classId: string) => flightOf(new WarController(classId, 'even').player.ship.shipClass).turn;
  check('no ship turns faster', WAR_SHIPS.every((s) => s === CORONA || turning(s.classId) < turning(CORONA.classId) * 0.9), WAR_SHIPS.map((s) => [s.title, turning(s.classId)]));
  check('nobody else flies it', !FIGHTERS.includes(CORONA));
  {
    const { war, engine, at, run } = fresh();
    const foe = at(0);
    foe.shields.back.current = foe.shields.back.max = 300;
    war.fire(engine);
    const seen: number[] = [];
    let before = 300;
    for (let i = 0; i < 40; i++) {
      run(0.05);
      if (foe.shields.back.current < before - 5) seen.push(before - foe.shields.back.current);
      before = foe.shields.back.current;
    }
    check('one press fires three rounds, one after the other', seen.length === 3 && seen.every((n) => Math.abs(n - 60) < 60 * 0.12), seen);
  }
  for (const open of [true, false]) {
    const { war, engine, me, at, reload, run } = fresh();
    const foe = at(Math.PI);
    foe.hull = foe.maxHull = 3000;
    if (open) SIDES.forEach((s) => (foe.shields[s].current = 0));
    war.fire(engine);
    const [, fired] = reload();
    check(open ? 'Space fires the torpedo at an open side behind it' : 'and saves it from a shield', fired === open);
    if (!open) continue;
    run(0.3);
    const shot = engine.projectiles.find((p) => p.ownerId === me.ship.id)!;
    check('it leaves behind the ship', shot.position.z < me.ship.position.z - 5 && shot.velocity.z < 0, [shot.position, shot.velocity]);
    run(2.5);
    check('and breaks the hull', 3000 - foe.hull > 250, 3000 - foe.hull);
  }
}

// The Pivot is the missile ship: no arcs, but its heading decides which side of the target its missiles hit
{
  const deg = Math.PI / 180;
  const [swarm, heavy] = PIVOT.guns!;
  /** A target straight ahead of where the ship looked at first, that keeps its nose to it and does not move. */
  const scene = (turned: number, far = 45, kind: 'cruiser' | 'command' = 'cruiser') => {
    const all = alone(PIVOT.classId);
    const { war, me, engine } = all;
    const foe = war.add(kind, 'cinder', { x: -300, z: -100 + far }, Math.PI);
    foe.hull = foe.maxHull = 5000;
    SIDES.forEach((s) => (foe.shields[s].current = foe.shields[s].max = 300));
    me.ship.targetId = foe.id;
    me.ship.rotation.y = turned * deg;
    ShipFlightController.initFlightState(me.ship);
    const [x, z] = [foe.position.x, foe.position.z];
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 20) {
        engine.update(1 / 20);
        Object.assign(foe.position, { x, z });
        foe.rotation.y = Math.PI;
        SIDES.forEach((s) => (me.ship.shields[s].current = me.ship.shields[s].max));
      }
    };
    return { ...all, foe, run };
  };
  // Port is on the +X side of a ship that looks along +Z, so on the other side for one that looks back at it
  for (const [turned, side] of [[0, 'front'], [28, 'front'], [75, 'starboard'], [-75, 'port'], [160, 'back'], [-160, 'back']] as const) {
    const { war, engine, me, foe, run } = scene(turned);
    check('the guide and the panel name the side before', war.struckSide(me.ship, foe) === side, [turned, war.struckSide(me.ship, foe)]);
    war.fire(engine, 0);
    check('a swarm leaves at once', engine.projectiles.filter((p) => p.bow).length === swarm.bends!.shots);
    run(7);
    const lost = SIDES.filter((s) => foe.shields[s].current < 280);
    check(`turned by ${turned} degrees, the missiles hit the ${side}`, lost.join() === side && 300 - foe.shields[side].current > 0.85 * swarm.baseDamage && foe.hull === 5000, [lost, foe.shields]);
  }
  for (const [turned, side] of [[0, 'front'], [80, 'starboard'], [165, 'back']] as const) {
    const { war, engine, foe, run, reload } = scene(turned);
    war.fire(engine);
    check('Space saves the heavy missile from a shield', reload().join() === 'true,false', reload());
    foe.shields[side].current = 0;
    war.fire(engine);
    check('and sends it once the side that it would hit is open', reload()[1]);
    foe.shields[side].max = 0;
    run(7);
    check('it goes into the hull there', 5000 - foe.hull > 0.85 * heavy.baseDamage, [turned, 5000 - foe.hull]);
  }
  {
    // Somebody right in the way is not hit, because ships only fire at their target
    const { war, engine, run } = scene(0);
    const other = war.add('cruiser', 'cinder', { x: -300, z: -78 }, Math.PI);
    const before = other.hull + SIDES.reduce((sum, s) => sum + other.shields[s].current, 0);
    war.fire(engine, 0);
    for (let i = 0; i < 30; i++) {
      run(0.05);
      Object.assign(other.position, { x: -300, z: -78 });
    }
    check('missiles only hit the ship they were meant for', other.hull + SIDES.reduce((sum, s) => sum + other.shields[s].current, 0) === before);
  }
  {
    const { war, engine, me, foe, reload } = scene(0, 18);
    war.fire(engine);
    check('up close no missile leaves', !reload().some(Boolean) && /Too close/.test(whyNoMissile(war, me.ship, foe) ?? ''), reload());
    const gone = scene(0, 95);
    gone.war.fire(gone.engine);
    check('and none from too far away', !gone.reload().some(Boolean));
  }
  {
    // A base is large: the way round it is wider, and still ends at its shield
    const { war, engine, foe, run } = scene(150, 85, 'command');
    war.fire(engine, 0);
    run(9);
    check('missiles go round a station as well', foe.shields.back.current < 300 || foe.hull < 5000, [foe.shields, foe.hull]);
  }
  {
    // The belts stop them, and the guide knows it before
    const { war, me } = alone(PIVOT.classId);
    let seen = 0;
    let round = 0;
    for (let i = 0; i < 400 && !(seen && round); i++) {
      const at = { x: Math.sin(i) * 260, z: Math.cos(i * 1.7) * 260 };
      const to = { x: at.x + Math.sin(i * 0.7) * 60, z: at.z + Math.cos(i * 0.7) * 60 };
      if (nearRock(at.x, at.z, 8) || nearRock(to.x, to.z, 8) || !walled(at, to)) continue;
      Object.assign(me.ship.position, at);
      const foe = war.add('cruiser', 'cinder', to, 0);
      const free = [0, 1.2, -1.2, 2.2, -2.2].map((turn) => courseOf(war, me.ship, foe, i * 0.7 + turn).stopped === null);
      if (!free[0]) seen++;
      if (!free[0] && free.some(Boolean)) round++;
    }
    check('a belt between them stops a straight missile, and some can be bent around it', seen > 0 && round > 0, [seen, round]);
  }
  check('a missile ship cannot take much', [HALBERD, CORONA].every((s) => s.shield > PIVOT.shield && s.hull > PIVOT.hull));
  check('only the player flies the Pivot', !FIGHTERS.includes(PIVOT));
}

// The Mason mines and builds with the crystal of its whole fleet
{
  const war = new WarController('works_mason', 'even');
  const engine = war.createEngine();
  const { player: hero } = war;
  const works = hero.works!;
  const fleet = war.commanders.tide;
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 20) engine.update(1 / 20);
  };
  const put = (x: number, z: number, heading = 0) => {
    Object.assign(hero.ship.position, { x, z });
    hero.ship.rotation.y = heading;
    hero.ship.speed = hero.ship.targetSpeed = 0;
    ShipFlightController.initFlightState(hero.ship);
  };
  const moon = war.moons.find((m) => m.refinery?.craft!.side === 'tide')!;
  const beside = (way: number, out: number) => put(moon.def.x + Math.sin(way) * (moon.rim + out), moon.def.z + Math.cos(way) * (moon.rim + out));
  const { way } = works.seamOf(moon);

  check('only the war knows the Mason', !ZONE_SHIPS.some((s) => s.classId === MASON.classId) && WAR_SHIPS.includes(MASON));
  const strength = (s: ZoneShip) => s.hull + 4 * s.shield;
  check('the Mason is weaker than every combat ship', ZONE_SHIPS.every((s) => MASON.shield < s.shield && strength(MASON) < strength(s)));
  check('it is the only hero of its fleet', war.heroesOf('tide').length === 1 && war.heroes.length === 2 && !war.heroes[1].works);
  check('and more frigates come with it', war.crafts.tide.filter((s) => s.craft!.kind === 'frigate').length > war.crafts.cinder.filter((s) => s.craft!.kind === 'frigate').length);

  {
    const other = new WarController('works_mason', 'even');
    other.createEngine();
    const frigate = other.crafts.tide.find((s) => s.craft!.kind === 'frigate')!;
    const [hull, guns, theirs] = [frigate.maxHull, other.commanders.tide.gunsUp, other.crafts.cinder.find((s) => s.craft!.kind === 'frigate')!.maxHull];
    other.teach(other.player, 2000, other.player.ship.position);
    check('the fleet of a Mason is stronger, and more so with each of its levels', hull > theirs && frigate.maxHull > hull && other.commanders.tide.gunsUp > guns && other.commanders.cinder.forge === 0, [theirs, hull, frigate.maxHull]);
    check('the fleets of the others are as they were', new WarController('tactical_kestrel', 'even').commanders.tide.forge === 0);
  }

  beside(way, 60);
  war.useSkill(engine);
  check('the mining beam needs a moon close by', !works.digging);
  beside(way, 18);
  war.useSkill(engine);
  run(4);
  const rich = works.load;
  works.load = 0;
  beside(way + Math.PI * 0.6, 18);
  run(4);
  check('the bright seam gives more', rich > works.load * 2 && works.load > 5, [rich, works.load]);
  for (let i = 0; i < 80 && !works.full; i++) run(1);
  check('the beam stops when the hold is full', works.full && !works.digging && works.load <= works.hold + 0.01);

  const [mined, load] = [fleet.mined, works.load];
  put(moon.refinery!.position.x, moon.refinery!.position.z - 20);
  run(3);
  check('the crystal goes to the whole fleet', works.load === 0 && works.brought > load - 0.1 && fleet.mined - mined > load && (hero.xp > 0 || hero.level > 1));
  check('and the bar says who brought it', fleet.ledger.some((e) => e.from === 'hero' && Math.abs(e.amount - load) < 1));

  put(230, -430, 0.4);
  Object.assign(fleet.purse, { base: 10, fleet: 20 });
  war.useSpecial(engine);
  check('without crystal the order waits', !!works.order && !works.order.station && fleet.crystal === 30);
  run(1.2);
  check('and nothing else is bought until then', fleet.saving.base === fleet.kept && !!fleet.kept);
  war.useSpecial(engine);
  check('the same key calls it off', !works.order);
  Object.assign(fleet.purse, { base: 60, fleet: 60 });
  war.useSpecial(engine);
  check('a turret is paid from both purses', !!works.order?.station && Math.abs(fleet.crystal - 25) < 0.01, fleet.crystal);
  const built = works.order!.station!;
  run(3);
  const part = built.craft!.built;
  put(230, -250);
  run(3);
  check('it only grows while the Mason is close', part > 0.2 && Math.abs(built.craft!.built - part) < 0.02, [part, built.craft!.built]);
  put(230, -430, 0.4);
  run(10);
  check('the turret is ready', built.craft!.built === 1 && works.turrets === 1 && !works.order);

  const wild = war.moons.find((m) => war.camps.guardsOf(m))!;
  put(wild.def.x, wild.def.z - wild.rim - 40);
  check('no refinery where guards are', typeof works.siteFor('refinery') === 'string');
  check('and none beside a refinery', (beside(way, 30), typeof works.siteFor('refinery') === 'string'));
  works.load = 50;
  works.lose();
  check('the cargo is lost with the ship', works.load === 0);
}

// A Solace repairs the ships of its fleet and makes them stronger
{
  const war = new WarController('sanctuary_support', 'even');
  const engine = war.createEngine();
  const { player: hero } = war;
  for (let t = 0; t < 40; t += 1 / 20) engine.update(1 / 20);
  const [first, second] = war.crafts.tide.filter((s) => s.craft!.def.power && !s.craft!.station);
  const base = war.crafts.tide.find((s) => s.craft!.kind === 'turret')!;
  Object.assign(hero.ship.position, { x: 0, z: -200 });
  [first, second, base].forEach((s, i) => Object.assign(s.position, { x: 12 * i - 12, z: -170 }));
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 20) engine.update(1 / 20);
  };
  const drain = (s: ShipEntity, share: number) => {
    s.hull = s.maxHull * share;
    SIDES.forEach((side) => (s.shields[side].current = s.shields[side].max * share));
  };
  drain(first, 0.8);
  drain(second, 0.4);
  drain(base, 0.2);
  check('it finds the ship that needs it most, but no station', patientFor(war, hero) === second);
  hero.ship.targetId = first.id;
  check('a ship that the player picked comes first', patientFor(war, hero) === first);
  hero.ship.targetId = null;
  const [hull, xp, credits] = [second.hull, hero.xp, hero.credits];
  war.useSkill(engine);
  run(0.4);
  check('E repairs it', second.hull > hull + 40, [hull, second.hull]);
  check('and it hits harder and takes less', second.craft!.lead > 1.1 && second.craft!.shelter < 1 && first.craft!.lead === 1, [second.craft!.lead, first.craft!.lead]);
  drain(first, 0.4);
  drain(second, 0.4);
  war.useSpecial(engine);
  run(0.4);
  check('Q does it for everybody near', first.craft!.lead > 1.1 && first.hull > first.maxHull * 0.5);
  for (let i = 0; i < 6; i++) {
    drain(second, 0.3);
    hero.ship.weapons.forEach((w) => (w.currentCooldown = 0));
    war.useSkill(engine);
  }
  check('repairs give experience and credits', hero.xp > xp && hero.credits > credits && hero.mended > 250, [hero.xp, hero.credits, hero.mended]);
  run(HELP.mendTime + 0.5);
  check('the help wears off', second.isDestroyed || second.craft!.liftFor === 0);
}

// The enemy hero starts at the camps
{
  const war = new WarController('vanguard_brawler', 'hard');
  const engine = war.createEngine();
  const foe = war.heroes[1];
  const captain = (war as unknown as { captains: { aim: string }[] }).captains[0];
  let [rushed, camps, nearest] = [0, 0, 1e9];
  for (let t = 0; t < 180; t += 1 / 20) {
    engine.update(1 / 20);
    if (foe.level >= 5) break;
    if (['army', 'raid', 'hunt'].includes(captain.aim) && war.camps.sites.some((s) => s.mobs.length)) rushed += 1 / 20;
    if (captain.aim === 'camp') camps += 1 / 20;
    nearest = Math.min(nearest, Math.hypot(foe.ship.position.x - HOME.tide.x, foe.ship.position.z - HOME.tide.z));
  }
  check('the enemy hero clears camps first and stays away from the base', camps > 60 && rushed < 20 && nearest > 215, [camps, rushed, nearest]);
}

// Neutral camps in Glass Moons
{
  const war = new WarController('vanguard_brawler', 'even');
  const engine = war.createEngine();
  const { camps, player: me } = war;
  const run = (secs: number) => {
    for (let t = 0; t < secs; t += 1 / 30) engine.update(1 / 30);
  };
  const free = war.moons.filter((m) => !m.refinery).map((m) => m.def.id);
  check('every moon to expand to is guarded, the two home moons are not', free.length === 5 && war.moons.every((m) => !!camps.guardsOf(m) === free.includes(m.def.id)), free);
  const { ship } = me;
  const site = camps.sites.find((s) => s.def.id === 'thistle')!;
  const place = (far: number) => {
    Object.assign(ship.position, { x: site.def.x + far, z: site.def.z });
    ship.hull = ship.maxHull;
  };
  place(80);
  run(4);
  check('a camp leaves those alone who stay away', site.mobs.length === 3 && site.mobs.every((m) => m.mob!.mode === 'idle') && !war.foesNear('tide', ship.position, 200).some((s) => s.mob));
  const home = war.command.tide!;
  const whole = home.hull;
  check('Tab finds them anyway', war.foesNear('tide', ship.position, 200, 'all').some((s) => s.mob));
  place(20);
  run(0.5);
  check('and goes for whoever comes close', site.mobs.every((m) => m.mob!.mode === 'fight' && m.mob!.prey === ship.id));
  const had = [me.xp + me.level, me.credits];
  [...site.mobs].forEach((mob) => {
    for (let i = 0; i < 200 && !mob.isDestroyed; i++) engine.applyDamage(ship, mob, 60, 'phaser_beam');
  });
  check('clearing it pays, and frees the moon', !camps.guardsOf(war.moon('thistle')) && camps.taken.tide === 1 && me.hunted === 3 && me.xp + me.level > had[0] && me.credits > had[1], [me.hunted, me.credits]);
  place(400);
  war.commanders.tide.opening = null;
  war.commanders.tide.jobs.length = 0;
  war.time = site.back + 1;
  run(0.5);
  check('it comes back while nobody mines there', site.mobs.length === 3);

  let early = '';
  for (let i = 0; i < 300; i++) {
    run(0.7);
    war.moons.forEach((m) => m.refinery && camps.guardsOf(m) && (early = m.def.id));
  }
  check('no fleet builds at a guarded moon', !early && war.moons.filter((m) => m.refinery).length >= 2, early);
  check('the camps do not touch a base', home.hull === whole);

  war.time = COLOSSUS.first + 1;
  run(0.5);
  const great = camps.colossus!;
  const side = () => Object.values(great.shields).filter((arc) => arc.current <= 0).length;
  Object.assign(ship.position, { x: great.position.x + Math.sin(great.rotation.y) * 30, z: great.position.z + Math.cos(great.rotation.y) * 30 });
  for (let i = 0; i < 60 && !side(); i++) engine.applyDamage(ship, great, 60, 'phaser_beam');
  check('the Colossus comes after 8 minutes, with four sides of its own', !!great && side() === 1 && great.shields.front.current <= 0);
  for (let i = 0; i < 900 && !great.isDestroyed; i++) engine.applyDamage(ship, great, 60, 'phaser_beam');
  run(0.6);
  check('whoever destroys it has a stronger fleet for a while', camps.shining('tide') && !camps.shining('cinder') && war.crafts.tide.every((s) => s.craft!.lead >= 1 + COLOSSUS.light.damage));
  check('one of them pays less than in Haven Reach', WILD.worth < 1);
}

{
  const war = new WarController('works_mason', 'even', { twinFangs: true });
  const engine = war.createEngine();
  const [lead, flank] = war.rivals;
  war.teach(war.player, 20, war.player.ship.position);
  war.teach(lead, 20, lead.ship.position);
  check('solo XP and Normal captain rewards', war.player.xp === 25 && lead.xp === 16);
  const [near, far] = war.crafts.tide.filter(s => s.craft!.kind === 'frigate');
  Object.assign(near.position, war.player.ship.position);
  near.position.z += 35;
  Object.assign(far.position, war.player.ship.position);
  far.position.z += 140;
  engine.update(0.05);
  check('only nearby escorts benefit from the solo pilot',
    near.craft!.lead === 1.25 && near.craft!.shelter === 0.85 &&
    far.craft!.lead === 1 && war.command.tide!.craft!.lead === 1);
  check('Twin Fangs keeps a solo hero even with a saved Mason', war.heroes.length === 3 && !war.player.works && war.heroesOf('tide').length === 1);
  check('two different CPU ships fight together', lead.setup !== flank.setup && war.heroesOf('cinder').length === 2 && lead.ship.team === flank.ship.team);
  check('each expansion has its own defenders', war.moons.length === 9 && war.moons.every(m => m.refinery || war.camps.sites.some(s => s.def.moon === m.def.id)));
  check('the captains start on separate approaches', lead.ship.position.x > 0 && flank.ship.position.x < 0);
  for (let i = 0; i < 100; i++) engine.update(0.05);
  check('both CPU captains fly', war.rivals.every(h => Math.abs(h.ship.position.x) > 65));
  Object.assign(flank.ship.position, war.player.ship.position);
  check('the second enemy can be spotted independently', war.rivalSeen(flank) && !war.rivalSeen(lead));
  const glass = new WarController('works_mason');
  check('Glass Moons keeps its original crew and moons', glass.rivals.length === 1 && glass.heroes.length === 2 && glass.moons.length === 7);
}

// The belts of the war are solid
{
  const bare = [...CAMPS_OF_WAR, ...FANG_CAMPS].filter((c) => rockGap(c.x, c.z) < 20 || MOONS.concat(FANG_MOONS).some((m) => rockGap(m.x, m.z) < m.radius + 25)).map((c) => c.id);
  check('no camp and no moon is in the rock', !bare.length && SIDES_OF_WAR.every((s) => rockGap(HOME[s].x, HOME[s].z) > 60), bare);
  check('both halves of the map are the same', [[100, 180], [433, -200], [300, 400], [50, 500]].every(([x, z]) => Math.abs(rockGap(x, z) - rockGap(-x, -z)) < 1e-6));
  let [lost, inside, detour] = [0, 0, 0];
  const place = (): { x: number; z: number } => {
    for (;;) {
      const [turn, out] = [Math.random() * Math.PI * 2, 620 * Math.sqrt(Math.random())];
      const at = { x: Math.sin(turn) * out, z: Math.cos(turn) * out };
      if (rockGap(at.x, at.z) > 3) return at;
    }
  };
  for (let i = 0; i < 300; i++) {
    const [at, to] = [place(), place()];
    const far = wayLength(at, to);
    let flown = 0;
    for (; Math.hypot(at.x - to.x, at.z - to.z) > 3 && flown < 3000; flown += 2) {
      const next = nextTurn(at, to);
      const long = Math.hypot(next.x - at.x, next.z - at.z) || 1;
      at.x += ((next.x - at.x) / long) * Math.min(2, long);
      at.z += ((next.z - at.z) / long) * Math.min(2, long);
      if (rockGap(at.x, at.z) < -0.5) inside++;
    }
    if (flown >= 3000) lost++;
    else if (flown > far * 1.1 + 15) detour++;
  }
  check('a way leads around the belts from everywhere to everywhere', !lost && !inside && !detour, [lost, inside, detour]);

  // Straight through both belts, if they were not there
  const fly = (from: [number, number], to: [number, number], jump: boolean) => {
    const war = new WarController('vector_dragoon', 'calm');
    const engine = war.createEngine();
    const { ship } = war.player;
    war.camps.sites.forEach((s) => (s.mobs.forEach((m) => (m.isDestroyed = true)), (s.mobs = [])));
    engine.update(0.05);
    Object.assign(ship.position, { x: from[0], z: from[1] });
    ship.waypoint = { x: to[0], z: to[1] };
    let [closest, time, jumped] = [1e9, 0, false];
    for (; time < 90 && Math.hypot(ship.position.x - to[0], ship.position.z - to[1]) > 20; time += 1 / 30) {
      if (!jump) war.player.lastHit = war.time;
      engine.update(1 / 30);
      jumped ||= war.player.jump.running;
      closest = Math.min(closest, rockGap(ship.position.x, ship.position.z));
    }
    return { time, closest, jumped };
  };
  const [slow, fast] = [fly([110, 20], [330, 20], false), fly([110, 20], [600, 110], true)];
  check('a course leads through a pass', slow.time < 60 && slow.closest > 5.5 && !slow.jumped, slow);
  check('and a jump as well', fast.time < 60 && fast.closest > 5.5 && fast.jumped, fast);

  // On both sides of the inner belt
  const war = new WarController('vanguard_brawler', 'even');
  const engine = war.createEngine();
  war.camps.sites.forEach((s) => (s.mobs = []));
  engine.update(0.05);
  const me = war.player.ship;
  const foe = war.crafts.cinder.find((s) => s.craft!.kind === 'frigate')!;
  const stand = (hole: boolean) => {
    const turn = ((hole ? 128 : 90) * Math.PI) / 180;
    [[me, 172], [foe, 238]].forEach(([s, out]) => {
      Object.assign((s as ShipEntity).position, { x: Math.sin(turn) * (out as number), z: Math.cos(turn) * (out as number) });
      ShipFlightController.getFlightState(s as ShipEntity).linearVelocity = { x: 0, y: 0, z: 0 };
    });
    me.rotation.y = turn;
    me.targetId = foe.id;
  };
  stand(true);
  const seen = war.foesNear('tide', me.position, 90).includes(foe);
  const open = war.blocked(me.position, foe.position);
  stand(false);
  check('nobody notices or shoots through a belt', seen && !open && !war.foesNear('tide', me.position, 90).includes(foe) && war.blocked(me.position, foe.position) && !war.guns().some((g) => g.mark));
  const before = foe.hull + Object.values(foe.shields).reduce((sum, a) => sum + a.current, 0);
  for (let t = 0; t < 4; t += 1 / 20) {
    stand(false);
    me.weapons.forEach((w) => (w.currentCooldown = 0));
    war.fire(engine);
    engine.update(1 / 20);
  }
  check('shots end in the rock', foe.hull + Object.values(foe.shields).reduce((sum, a) => sum + a.current, 0) >= before - 0.01, before);
  me.targetSpeed = me.shipClass.maxSpeed;
  me.waypoint = null;
  for (let t = 0; t < 10; t += 1 / 20) engine.update(1 / 20);
  check('and so do ships', rockGap(me.position.x, me.position.z) > 5.5 && Math.hypot(me.position.x, me.position.z) < 185, me.position);
}

console.log(failed ? `${failed} failed` : 'all fine');
if (failed) process.exitCode = 1;
