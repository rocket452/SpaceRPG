/**
 * Quick checks of rules that a fight simulation does not show when they break. Ends with an error if one fails.
 *
 *   npx tsx scripts/rules-check.ts
 */
import { noJump, runJump } from '../src/game/jumpDrive';
import * as THREE from 'three';
import { SpaceCombatEngine } from '../src/game/spaceCombatEngine';
import { has, loadout, mountWeapon, rollWeapon, sourcesOf, SPARE, take } from '../src/game/zone/arsenal';
import { MAKES, PLAIN } from '../src/game/zone/makes';
import { HuntingZoneController } from '../src/game/zone/HuntingZoneController';
import { HERO, canRaise, learn, raise, xpToNext } from '../src/game/war/heroes';
import { ITEMS, ROOM } from '../src/game/war/items';
import { nextTurn, rockGap, wayLength } from '../src/game/war/belts';
import { CAMPS_OF_WAR, COLOSSUS, WILD } from '../src/game/war/campData';
import { FANG_CAMPS, FANG_MOONS } from '../src/game/war/twinFangs';
import { MUSTER } from '../src/game/war/Commander';
import { MASON } from '../src/game/war/mason';
import { HARROW, type Harrow, LANCE } from '../src/game/war/harrow';
import { MAGPIE, type Magpie } from '../src/game/war/magpie';
import { followers, rallyRest } from '../src/game/war/rally';
import { RAMPART, type Rampart } from '../src/game/war/rampart';
import { WAR_SHIPS } from '../src/game/war/warShips';
import { HELP, patientFor } from '../src/game/war/support';
import { WarController } from '../src/game/war/WarController';
import { CRAFT, HOME, MOONS, SIDES_OF_WAR, SITES, WAR, WAR_SIZES } from '../src/game/war/warData';
import { PART_TUNING, PARTS, POINTS, runParts } from '../src/game/zone/parts';
import { AGAINST, ALL_WEAPONS, arcOn, type Build, fits, hullOf, HULLS, toWeapon, YARD_WEAPONS, type YardWeapon, yardWeapon } from '../src/game/zone/shipyard';
import { buy, offers, SHOP, shopOf, whyNot } from '../src/game/zone/shop';
import { acquire, fitModule, type FitIds, fitOf, missing, moduleOf, MODULES, owns, SLOTS, STANDARD } from '../src/game/zone/modules';
import { rollRewards, takeReward } from '../src/game/raid/raidRewards';
import { MOBS, type MobKind, ZONE_SHIPS, type ZoneShip, zoneShipFor } from '../src/game/zone/zoneData';
import { burnOut, drifting } from '../src/game/zone/zoneShips';
import { ShipModelBuilder } from '../src/game/shipModelBuilder';
import { loadProgress, newProgress, saveProgress } from '../src/game/zone/zoneProgress';
import { SIDES } from '../src/game/shieldRecharge';
import { ShipFlightController } from '../src/game/ShipFlightController';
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
    for (const mount of hull.mounts) {
      for (const weapon of (mount.turret ? [] : ['beam', 'stall', 'pulse.wide', 'beam.focused']).map((id) => yardWeapon(id)!).filter((w) => fits(mount, w))) {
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

// The makes of weapons: a choice and not progress, and what each of them does
{
  const makes = MAKES.filter((m) => m !== PLAIN);
  check('every make gives something and costs something', makes.every((m) => m.gives && m.costs));
  check('there are 12 of each gun and 8 of each torpedo', YARD_WEAPONS.every((w) => ALL_WEAPONS.filter((o) => o.kind === w.kind).length === (w.disables ? 8 : 12)), ALL_WEAPONS.length);
  check('a plain weapon is what it always was', yardWeapon('battery') === YARD_WEAPONS.find((w) => w.id === 'battery') && yardWeapon('battery.no') === undefined);
  // Damage in the long run stays close to a plain one: more of it needs a condition, a narrower arc or slower shots
  const worth = (w: YardWeapon) => (w.damage / w.cooldown) * (w.make.bonus ? (w.make.bonus.more + w.make.bonus.less) / 2 : 1);
  const off = ALL_WEAPONS.filter((w) => !w.disables).map((w) => ({ id: w.id, worth: worth(w) / worth(yardWeapon(w.kind)!) })).filter((w) => w.worth < 0.74 || w.worth > 1.26);
  check('no make is far stronger or weaker than the plain gun', !off.length, off);
  const hull = hullOf('vanguard_brawler');
  const [bow, turret] = ['bow', 'turret'].map((id) => hull.mounts.find((m) => m.id === id)!);
  check('a focused gun loses part of the circle on a turret, a wide one gains nothing', arcOn(turret, yardWeapon('beam.focused')!) === 216 && arcOn(turret, yardWeapon('beam.wide')!) === 360 && arcOn(turret, yardWeapon('beam')!) === 360);
  const narrow = toWeapon(turret, yardWeapon('beam.focused')!, 50);
  const reaches = (degrees: number) => SpaceCombatEngine.isInFiringArc({ x: 0, y: 0, z: 0 }, 0, { x: 20 * Math.sin((degrees * Math.PI) / 180), y: 0, z: 20 * Math.cos((degrees * Math.PI) / 180) }, narrow.firingArc, narrow);
  const [drawn] = ShipModelBuilder.createWeaponArcVisualizer([narrow]).children as THREE.Mesh<THREE.RingGeometry>[];
  check('and it is drawn that way', [0, 100, -100].every(reaches) && ![115, -115, 180].some(reaches) && Math.abs(drawn.geometry.parameters.thetaLength - (216 * Math.PI) / 180) < 0.01, drawn.geometry.parameters);
  const swift = toWeapon(bow, yardWeapon('stall.swift')!, 50).guided!;
  const slow = toWeapon(bow, yardWeapon('stall')!, 50).guided!;
  check('a swift torpedo flies as far, only faster', swift.speed > slow.speed * 1.5 && Math.abs(swift.speed * swift.life - slow.speed * slow.life) < 1 && swift.turn < slow.turn, swift);
}
{
  const stage = (lineup = 'mender', count = 1) => {
    const zone = new HuntingZoneController(newProgress('vanguard_brawler'), { classId: 'vanguard_brawler', lineup, count });
    const engine = zone.createEngine();
    const [foe] = zone.mobs;
    zone.mobs.forEach((m) => (m.hull = m.maxHull = 1e6));
    engine.player.targetId = foe.id;
    Object.assign(foe.position, { x: 0, z: 0 });
    foe.rotation.y = 0;
    const place = (x: number, z: number, share = 0) => {
      Object.assign(engine.player.position, { x, z });
      engine.player.speed = engine.player.shipClass.maxSpeed * share;
    };
    /** Average damage of a hit on the bare hull. */
    const hit = (make: string, type = 'phaser_beam', shield = 0) => {
      let sum = 0;
      for (let i = 0; i < 300; i++) {
        SIDES.forEach((side) => (foe.shields[side].current = shield));
        foe.hull = foe.maxHull;
        const before = foe.hull + SIDES.reduce((s, side) => s + foe.shields[side].current, 0);
        engine.applyDamage(engine.player, foe, 1000, type, { ...engine.player.position }, 0.1, undefined, make);
        sum += before - foe.hull - SIDES.reduce((s, side) => s + foe.shields[side].current, 0);
      }
      return sum / 300;
    };
    return { zone, engine, foe, place, hit };
  };
  const { zone, engine, foe, place, hit } = stage();
  /** How much more a make does than a plain one, from a place and at a share of the top speed. */
  const more = (make: string, x: number, z: number, share = 0) => {
    place(x, z, share);
    return hit(make) / hit('plain');
  };
  const near = (value: number, wanted: number) => Math.abs(value - wanted) < 0.05;
  const seen = {
    close: [more('close', 0, 15), more('close', 0, 30)], flank: [more('flank', 0, -20), more('flank', 0, 20), more('flank', 20, 0)],
    steady: [more('steady', 0, 20, 0.3), more('steady', 0, 20, 0.7)], running: [more('running', 0, 20, 0.9), more('running', 0, 20, 0.5)],
  };
  check('a point-blank gun is good up close only', near(seen.close[0], 1.4) && near(seen.close[1], 0.75), seen.close);
  check('a flanking gun is good from behind only', near(seen.flank[0], 1.4) && near(seen.flank[1], 0.85) && near(seen.flank[2], 0.85), seen.flank);
  check('a steady gun is good at slow speed only', near(seen.steady[0], 1.3) && near(seen.steady[1], 0.8), seen.steady);
  check('a running gun is good at high speed only', near(seen.running[0], 1.3) && near(seen.running[1], 0.8), seen.running);

  // The gun on its key says so before the shot
  const { progress } = zone;
  take(progress, yardWeapon('beam.steady')!);
  mountWeapon(progress, 'beam.steady', 'turret');
  const refitted = new HuntingZoneController(progress);
  const flying = refitted.createEngine();
  const prey = refitted.mobs[0];
  refitted.player.safe = false;
  Object.assign(flying.player.position, { x: prey.position.x, z: prey.position.z - 20 });
  flying.player.targetId = prey.id;
  const pays = (share: number) => {
    flying.player.speed = flying.player.shipClass.maxSpeed * share;
    return refitted.guns().find((g) => g.weapon.make === 'steady')?.open;
  };
  check('its key lights up while the bonus counts', pays(0.2) === true && pays(0.9) === false, refitted.guns().map((g) => [g.weapon.make, g.open]));

  place(0, 20);
  const { ship } = zone.player;
  SIDES.forEach((side) => (ship.shields[side].current = ship.shields[side].max * (side === 'back' ? 0.2 : 0.6)));
  const back = ship.shields.back.current;
  const others = SIDES.filter((side) => side !== 'back').map((side) => ship.shields[side].current);
  foe.hull = foe.maxHull;
  const hull = foe.hull;
  engine.applyDamage(ship, foe, 200, 'phaser_beam', { ...ship.position }, 0.1, undefined, 'siphon');
  const gain = ship.shields.back.current - back;
  check('a siphon gun fills the weakest side', gain > 0 && Math.abs(gain - 0.2 * (hull - foe.hull)) < 2 && SIDES.filter((side) => side !== 'back').every((side, i) => ship.shields[side].current === others[i]), [gain, hull - foe.hull]);

  const lasting = (make?: string) => {
    Object.assign(foe.mob!.parts.down, { engines: 0 });
    SIDES.forEach((side) => (foe.shields[side].current = 0));
    engine.applyDamage(ship, foe, 100, 'stall_torpedo', { ...ship.position }, 0.1, undefined, make);
    return foe.mob!.parts.down.engines;
  };
  check('a lasting torpedo keeps the part out for 18 s', lasting('lasting') === 18 && lasting() === PART_TUNING.down, [lasting('lasting'), lasting()]);
  foe.mob!.parts.down.engines = 15;
  SIDES.forEach((side) => (foe.shields[side].current = 0));
  engine.applyDamage(ship, foe, 100, 'stall_torpedo', { ...ship.position });
  check('a plain one after it does not make that shorter', foe.mob!.parts.down.engines === 15);
  const shielded = hit('blast', 'stall_torpedo', 1e6) / hit('', 'stall_torpedo', 1e6);
  const bare = hit('blast', 'stall_torpedo') / hit('', 'stall_torpedo');
  check('a blast torpedo is for shields', near(shielded, 5) || shielded > 4.5, shielded);
  check('and weaker against a hull', near(bare, 0.7 / AGAINST.stall_torpedo.hull), bare);
  const hold = () => { Object.assign(foe.mob!.parts.down, { engines: 0 }); hit('blast', 'stall_torpedo', 1e6); return foe.mob!.parts.down.engines; };
  check('but knocks nothing out through a shield', hold() === 0);

  const pack = stage('skiff', 3);
  const [first, second, third] = pack.zone.mobs;
  pack.place(0, 20);
  Object.assign(second.position, { x: 10, z: 0 });
  if (third) Object.assign(third.position, { x: 40, z: 0 });
  const health = () => pack.zone.mobs.map((m) => m.hull + SIDES.reduce((s, side) => s + m.shields[side].current, 0));
  pack.zone.mobs.forEach((m) => (m.mob!.mode = 'idle'));
  let before = health();
  second.mob!.mode = 'idle';
  second.mob!.camp = { ...second.mob!.camp, id: 'elsewhere' };
  pack.engine.applyDamage(pack.engine.player, first, 300, 'phaser_beam', { ...pack.engine.player.position }, 0.1, undefined, 'burst');
  check('a bursting gun leaves those alone who are not in the fight', health()[1] === before[1], [before, health()]);
  pack.zone.provoke(second, pack.zone.player, 1);
  before = health();
  pack.engine.applyDamage(pack.engine.player, first, 300, 'phaser_beam', { ...pack.engine.player.position }, 0.1, undefined, 'burst');
  const now = health();
  check('and hits those in the fight who are close', now[1] < before[1] && before[1] - now[1] < before[0] - now[0], [before, now]);
}

// Weapons that are found: once found they fit on every hull as often as the player likes
{
  const on = (zone: HuntingZoneController) => loadout(zone.progress).map((w) => `${w.mount.id}:${w.weapon.id}`).join();
  const progress = newProgress('vanguard_brawler');
  const lance = yardWeapon('lance.wide')!;
  const zone = new HuntingZoneController(progress);
  const engine = zone.createEngine();
  const guns = () => engine.player.weapons.filter((w) => w.mountAt).map((w) => w.model).join();
  check('a new hull comes with plain weapons', on(zone) === 'left:battery,bow:stall,turret:beam,right:battery,stern:beam', on(zone));
  check('nobody mounts what they do not have', !mountWeapon(progress, lance.id, 'left') && on(zone).startsWith('left:battery'), on(zone));
  check('a weapon can be taken once', take(progress, lance) && !take(progress, lance) && progress.weapons.join() === lance.id && progress.fresh.join() === lance.id && !take(progress, yardWeapon('beam')!));
  check('a heavy weapon does not go on a light hardpoint', !mountWeapon(progress, lance.id, 'turret') && on(zone).includes('turret:beam'), on(zone));
  check('it goes on two hardpoints at once', mountWeapon(progress, lance.id, 'left') && mountWeapon(progress, lance.id, 'right') && on(zone) === 'left:lance.wide,bow:stall,turret:beam,right:lance.wide,stern:beam', on(zone));
  mountWeapon(progress, 'beam', 'left', 'stern');
  check('a heavy weapon does not change places onto a light hardpoint', on(zone) === 'left:beam,bow:stall,turret:beam,right:lance.wide', on(zone));
  mountWeapon(progress, 'pulse', 'turret');
  mountWeapon(progress, 'pulse', 'left', 'turret');
  check('two weapons on the ship change places', on(zone) === 'left:pulse,bow:stall,turret:beam,right:lance.wide', on(zone));
  mountWeapon(progress, 'beam', 'stern');
  engine.player.weapons.find((w) => w.model === 'stall')!.currentCooldown = 5;
  const others = engine.player.weapons.filter((w) => !w.mountAt).length;
  zone.refit();
  check('the ship in flight has them too', guns() === 'pulse,stall,beam,lance,beam' && engine.player.weapons.filter((w) => !w.mountAt).length === others, guns());
  check('what stayed keeps its cooldown', engine.player.weapons.find((w) => w.model === 'stall')!.currentCooldown === 5);
  const gun = engine.player.weapons.find((w) => w.model === 'lance')!;
  check('its make counts in flight', gun.make === 'wide' && gun.arcAngleDegrees === lance.arc && gun.baseDamage === Math.round(yardWeapon('lance')!.damage * 0.9), gun);
  zone.player.calm = false;
  check('nothing can be changed in a fight', !zone.canRefit);
  Object.keys(progress.loadouts.vanguard_brawler).forEach((m) => mountWeapon(progress, progress.loadouts.vanguard_brawler[m], null, m));
  zone.refit();
  zone.fire(engine);
  zone.update(1 / 60, engine);
  check('a ship without weapons still flies', zone.guns().length === 0);

  // Everything can be found somewhere, and enemies only carry weapons that exist
  const special = ALL_WEAPONS.filter((w) => w.make !== PLAIN);
  check('somebody carries each weapon', special.every((w) => sourcesOf(w).length > 0), special.filter((w) => !sourcesOf(w).length).map((w) => w.id));
  check('enemies only like makes that exist', (Object.keys(MOBS) as MobKind[]).every((mob) => MOBS[mob].makes.every((make) => MOBS[mob].carries.some((kind) => !!yardWeapon(`${kind}.${make}`)))));
  check('every make has somebody who likes it', MAKES.every((m) => m === PLAIN || Object.values(MOBS).some((mob) => mob.makes.includes(m.id))));
  const owner = newProgress('vector_dragoon');
  (Object.keys(MOBS) as MobKind[]).forEach((mob) => {
    const all = special.filter((w) => MOBS[mob].carries.includes(w.kind));
    const news = all.filter(() => take(owner, rollWeapon(owner, mob))).length;
    check(`${mob}: always leaves something new behind while there is anything`, news === all.length || all.every((w) => has(owner, w)), [news, all.length]);
    check(`${mob}: and something that it carries after that`, MOBS[mob].carries.includes(rollWeapon(owner, mob).kind) && rollWeapon(owner, mob).make !== PLAIN);
  });
  check('everything can be collected', special.every((w) => has(owner, w)));
}
{
  // Finds: two early ones, and money for something that the player has already
  const progress = newProgress('vector_dragoon');
  const zone = new HuntingZoneController(progress);
  const engine = zone.createEngine();
  const kill = (n: number) => zone.mobs.filter((m) => !m.isDestroyed).slice(0, n).forEach((m) => {
    engine.applyDamage(engine.player, m, 99999, 'phaser_beam', { ...engine.player.position });
    zone.update(1 / 60, engine);
  });
  kill(9);
  check('two weapons in the first kills', progress.finds >= 2, progress.finds);
  const { credits } = progress;
  const known = progress.weapons.length;
  (zone as any).stow(yardWeapon('beam.siphon'));
  check('a new one goes into the inventory', progress.weapons.length === known + 1 && progress.credits === credits);
  (zone as any).stow(yardWeapon('beam.siphon'));
  check('a second one becomes credits', progress.weapons.length === known + 1 && progress.credits === credits + SPARE);
  // The kill before this one was the fifth or later
  const parts = zone.loot.filter((pod) => pod.part);
  check('and a part for the slots', parts.length >= 1 && parts.every(({ part }) => !owns(progress, part!)), parts.length);
  progress.materials = {};
  (zone as any).unpack(moduleOf('spite'));
  (zone as any).unpack(moduleOf('spite'));
  check('a part that is there already becomes credits', progress.modules.filter((id) => id === 'spite').length === 1 && progress.credits === credits + 2 * SPARE);
}
{
  // The shop at the outpost
  const progress = { ...newProgress('vector_dragoon'), level: 4 };
  const zone = new HuntingZoneController(progress);
  const engine = zone.createEngine();
  const shop = shopOf(progress);
  const goods = (stock: string[]) => stock.map((id) => yardWeapon(id)!);
  const groups = (stock: string[]) => goods(stock).map((w) => (w.disables ? 't' : w.size[0])).join('');
  check('the shop has two light guns, two heavy ones and two torpedoes, all of different makes', groups(shop.stock) === 'llhhtt' && new Set(goods(shop.stock).map((w) => w.kind)).size === 6 && new Set(goods(shop.stock).map((w) => w.make.id)).size === 6, shop.stock);
  const [cheap, , , , , dear] = shop.stock;
  check('nothing is sold without credits', !buy(progress, dear) && !progress.weapons.length && !!whyNot(progress));
  progress.credits = SHOP.price + 5;
  check('a sale costs what it says', buy(progress, cheap) && progress.credits === 5 && progress.weapons.join() === cheap && !offers(progress).some((w) => w.id === cheap), progress.credits);
  progress.credits = 9999;
  check('and cannot be repeated', !buy(progress, cheap) && progress.credits === 9999);
  take(progress, yardWeapon(shop.stock[0])!);
  check('what was found meanwhile is not for sale any more', offers(progress).length === 4 && !buy(progress, shop.stock[0]), offers(progress));
  shop.kept = dear;
  progress.kills += SHOP.every - 1;
  check('the offers stay for a while', shopOf(progress) === shop);
  progress.kills++;
  const next = shopOf(progress);
  check('then come new ones, but the kept one stays', next !== shop && next.stock.length === 6 && next.stock.includes(dear) && next.kept === dear && groups(next.stock) === 'llhhtt' && new Set(goods(next.stock).map((w) => w.kind)).size === 6, next);
  check('and nothing that the player has', next.stock.every((id) => !progress.weapons.includes(id)));
  ALL_WEAPONS.forEach((w) => take(progress, w));
  progress.kills += SHOP.every;
  check('a pilot who has everything finds an empty shop', shopOf(progress).stock.length === 0 && offers(progress).length === 0);
  zone.update(1 / 60, engine);
  check('the shop is open at the outpost', zone.player.safe && zone.canBuy);
  engine.player.position.x = 200;
  zone.update(1 / 60, engine);
  check('and nowhere else', !zone.player.safe && !zone.canBuy);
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
  zone.refitModules();
  check('a Gyro drive turns faster and flies slower', ship.shipClass.turnRate > usual.turn * 1.3 && ship.shipClass.maxSpeed < 10 && zone.player.speed === ship.shipClass.maxSpeed, ship.shipClass.turnRate);
  check('a Prow shield is strong in front and weak behind', Math.abs(ship.shields.front.max - usual.front * 1.5) < 1 && Math.abs(ship.shields.back.max - usual.back * 0.4) < 1, ship.shields);
  check('changing it does not repair a side', Math.abs(ship.shields.front.current / ship.shields.front.max - 0.5) < 0.01, ship.shields.front);
  progress.classId = 'vector_dragoon';
  check('every hull has its own slots', fitOf(progress).engine === STANDARD.engine && fitModule(progress, sprint) && fitOf(progress).engine === sprint);
  progress.classId = 'vanguard_brawler';
  check('and the others keep theirs', fitOf(progress).engine === gyro && fitOf(progress).shield === prow);
  fitModule(progress, STANDARD.engine);
  fitModule(progress, STANDARD.shield);
  zone.refitModules();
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
  const { weapons, fresh, loadouts, finds, ...old } = { ...newProgress('sanctuary_support'), level: 5, credits: 77 };
  store['spacerpg.zone.v1'] = JSON.stringify(old);
  const loaded = loadProgress()!;
  new HuntingZoneController(loaded);
  check('a save from before weapons were found still loads', loaded?.level === 5 && loaded.credits === 77 && loadout(loaded).length === 4, loaded);
  loaded.weapons.push('no such weapon', 'beam', 'pulse.heavy', 'pulse.heavy');
  loaded.fresh.push('beam.wide', 'pulse.heavy');
  loaded.loadouts.sanctuary_support.left = 'no such weapon';
  saveProgress(loaded);
  const again = loadProgress()!;
  shopOf(again);
  saveProgress(again);
  check('the shop is the same after a break', JSON.stringify(loadProgress()!.shop) === JSON.stringify(again.shop));
  again.shop!.stock[0] = 'no such weapon';
  saveProgress(again);
  check('a shop that makes no sense is filled anew', !loadProgress()!.shop);
  // All four slots used to hold gear that only made numbers bigger
  store['spacerpg.zone.v1'] = JSON.stringify({ ...old, credits: 100, materials: { ray: 3, 'no such thing': 2 }, gear: { hull: { slot: 'hull', rarity: 0, bonus: 0.04 }, engine: { slot: 'engine', rarity: 1, bonus: 0.05 }, shield: { slot: 'shield', rarity: 1, bonus: 0.09 } }, fits: { sanctuary_support: { engine: 'gyro', shield: 'gyro' } }, modules: ['nonsense', 'comet', 'comet'] });
  const traded = loadProgress()!;
  check('old gear becomes credits, once', traded.credits === 1000 && traded.traded === 900 && !('gear' in traded), traded);
  saveProgress(traded);
  check('really only once', loadProgress()!.credits === 1000);
  check('slots only hold what fits there and belongs to the pilot', traded.modules.join() === 'comet' && traded.fits.sanctuary_support.engine === 'engine' && traded.fits.sanctuary_support.shield === 'shield' && traded.fits.sanctuary_support.coil === 'coil' && Object.keys(traded.materials).join() === 'ray', traded);
  const prize = rollRewards('normal');
  check('a raid offers a part and a weapon that the pilot does not have, or credits', prize.length === 3 && !owns(traded, prize[0].module!) && !has(traded, prize[1].weapon!) && prize[2].credits === 250, prize);
  prize.forEach(takeReward);
  const winner = loadProgress()!;
  check('the pilot gets what they chose', winner.modules.includes(prize[0].module!.id) && winner.weapons.includes(prize[1].weapon!.id) && winner.credits === 1250, winner);
  saveProgress({ ...traded, modules: MODULES.map((m) => m.id), weapons: ALL_WEAPONS.map((w) => w.id) });
  check('only credits for those who have everything', rollRewards('hard').map((r) => r.credits).join() === '350');
  check('weapons that no longer exist disappear', again.weapons.join() === 'pulse.heavy' && again.fresh.join() === 'pulse.heavy' && loadout(again).length === 3, again);
  // Weapons used to have a rarity, a damage bonus and traits
  const find = (id: string, kind: string, traits: string[] = [], more = {}) => ({ id, kind, rarity: traits.length, bonus: 0.1, traits, ...more });
  const wreck = { ...old, classId: 'vanguard_brawler', credits: 10, shop: { stock: [find('s', 'beam', ['wide'])], until: 50 },
    weapons: [find('a', 'battery', [], { standard: true }), find('b', 'lance', ['far', 'wide']), find('c', 'beam', ['strong']), find('d', 'beam'), find('e', 'stall', ['strong']), find('f', 'beam', ['strong']), find('g', 'gone', ['wide'])],
    loadouts: { vanguard_brawler: { left: 'a', right: 'b', turret: 'c', stern: 'd', bow: 'e' } } };
  store['spacerpg.zone.v1'] = JSON.stringify(wreck);
  const remade = loadProgress()!;
  check('old finds become the makes that come closest', [...remade.weapons].sort().join() === 'beam.focused,lance.long,lance.wide,stall.heavy', remade.weapons);
  check('and stay where they were', JSON.stringify(remade.loadouts.vanguard_brawler) === JSON.stringify({ left: 'battery', bow: 'stall.heavy', turret: 'beam.focused', right: 'lance.long', stern: 'beam' }) , remade.loadouts);
  check('common and spare ones become credits', remade.credits === 10 + 2 * SPARE && remade.remade === true && !remade.shop, remade.credits);
  saveProgress(remade);
  check('only once', JSON.stringify(loadProgress()) === JSON.stringify(remade));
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
  check('the other maps know nothing of them', WAR_SHIPS.length === 9 && [MAGPIE, HARROW, RAMPART].every((s) => WAR_SHIPS.includes(s) && !ZONE_SHIPS.some((z) => z.classId === s.classId)));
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
  check('a captain fights beside it', war.mate?.side === 'tide' && !war.mate.works && !war.heroes[1].works);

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
  check('Twin Fangs keeps a solo hero even with a saved Mason', war.heroes.length === 3 && !war.mate && !war.player.works && war.heroesOf('tide').length === 1);
  check('two different CPU ships fight together', lead.setup !== flank.setup && war.heroesOf('cinder').length === 2 && lead.ship.team === flank.ship.team);
  check('each expansion has its own defenders', war.moons.length === 9 && war.moons.every(m => m.refinery || war.camps.sites.some(s => s.def.moon === m.def.id)));
  check('the captains start on separate approaches', lead.ship.position.x > 0 && flank.ship.position.x < 0);
  for (let i = 0; i < 100; i++) engine.update(0.05);
  check('both CPU captains fly', war.rivals.every(h => Math.abs(h.ship.position.x) > 65));
  Object.assign(flank.ship.position, war.player.ship.position);
  check('the second enemy can be spotted independently', war.rivalSeen(flank) && !war.rivalSeen(lead));
  const glass = new WarController('works_mason');
  check('Glass Moons keeps its original crew and moons', glass.rivals.length === 1 && !!glass.mate && glass.moons.length === 7);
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
