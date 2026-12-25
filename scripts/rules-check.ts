/**
 * Quick checks of rules that a fight simulation does not show when they break. Ends with an error if one fails.
 *
 *   npx tsx scripts/rules-check.ts
 */
import * as THREE from 'three';
import { SpaceCombatEngine } from '../src/game/spaceCombatEngine';
import { canSell, type Found, forge, HOLD, priceOf, inHold, loadout, mountFound, rollFound, sell, sourcesOf, takeOff, weaponOf } from '../src/game/zone/arsenal';
import { HuntingZoneController } from '../src/game/zone/HuntingZoneController';
import { PART_TUNING, PARTS, POINTS, runParts } from '../src/game/zone/parts';
import { type Build, fits, HULLS, toWeapon, YARD_WEAPONS, yardWeapon } from '../src/game/zone/shipyard';
import { buy, costOf, SHOP, shopOf, whyNot } from '../src/game/zone/shop';
import { acquire, fitModule, fitOf, missing, moduleOf, MODULES, owns, STANDARD } from '../src/game/zone/modules';
import { rollRewards, takeReward } from '../src/game/raid/raidRewards';
import { MOBS, type MobKind, zoneShipFor } from '../src/game/zone/zoneData';
import { burnOut, drifting } from '../src/game/zone/zoneShips';
import { ShipModelBuilder } from '../src/game/shipModelBuilder';
import { loadProgress, newProgress, saveProgress } from '../src/game/zone/zoneProgress';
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

// Weapons that are found: the hold, the hardpoints and changing them in flight
{
  const item = (id: string, kind: string, more: Partial<Found> = {}): Found => ({ id, kind, rarity: 0, bonus: 0, traits: [], ...more });
  const on = (zone: HuntingZoneController) => loadout(zone.progress).map((w) => `${w.mount.id}:${w.weapon.id}`).join();
  const progress = newProgress('vanguard_brawler');
  progress.weapons.push(item('lance', 'lance', { rarity: 2, bonus: 0.1, traits: ['wide', 'far'] }), item('pulse', 'pulse'), item('spare', 'beam'));
  const zone = new HuntingZoneController(progress);
  const engine = zone.createEngine();
  const guns = () => engine.player.weapons.filter((w) => w.mountAt).map((w) => w.model).join();
  check('a new hull comes with its standard weapons', on(zone) === 'left:battery,bow:stall,turret:beam,right:battery,stern:beam', on(zone));
  check('a heavy weapon does not go on a light hardpoint', !mountFound(progress, 'turret', 'lance') && on(zone).includes('turret:beam'), on(zone));
  check('a weapon goes from the hold onto the ship', mountFound(progress, 'left', 'lance') && on(zone).startsWith('left:lance'), on(zone));
  check('and what was there goes into the hold', inHold(progress).some((w) => w.kind === 'battery' && w.standard), inHold(progress));
  const rear = progress.loadouts.vanguard_brawler.stern;
  mountFound(progress, 'left', rear);
  check('a heavy weapon does not change places onto a light hardpoint', on(zone) === 'left:beam,bow:stall,turret:beam,right:battery', on(zone));
  mountFound(progress, 'stern', 'pulse');
  mountFound(progress, 'turret', 'pulse');
  check('two weapons on the ship change places', on(zone) === 'left:beam,bow:stall,turret:pulse,right:battery,stern:beam', on(zone));
  mountFound(progress, 'right', 'lance');
  engine.player.weapons.find((w) => w.model === 'stall')!.currentCooldown = 5;
  const others = engine.player.weapons.filter((w) => !w.mountAt).length;
  zone.refit();
  check('the ship in flight has them too', guns() === 'beam,stall,pulse,lance,beam' && engine.player.weapons.filter((w) => !w.mountAt).length === others, guns());
  check('what stayed keeps its cooldown', engine.player.weapons.find((w) => w.model === 'stall')!.currentCooldown === 5);
  const lance = engine.player.weapons.find((w) => w.model === 'lance')!;
  check('its traits count in flight', lance.arcAngleDegrees === 50 && lance.baseDamage === 139 && lance.range > engine.player.weapons.find((w) => w.model === 'beam')!.range, lance);
  zone.player.calm = false;
  check('nothing can be changed in a fight', !zone.canRefit);
  const { credits } = progress;
  sell(progress, progress.weapons);
  check('only spare weapons that did not come with a ship can be sold', progress.credits > credits && !progress.weapons.some((w) => w.id === 'spare') && progress.weapons.filter((w) => w.standard).length === 5 && progress.weapons.some((w) => w.id === 'lance'), progress.weapons);
  takeOff(progress, 'right');
  check('until they are taken off', canSell(progress, progress.weapons.find((w) => w.id === 'lance')!));

  Object.values(progress.loadouts.vanguard_brawler).length && Object.keys(progress.loadouts.vanguard_brawler).forEach((m) => takeOff(progress, m));
  zone.refit();
  zone.fire(engine);
  zone.update(1 / 60, engine);
  check('a ship without weapons still flies', zone.guns().length === 0);

  // Everything can be found somewhere, and enemies only carry weapons that exist
  check('somebody carries each weapon', YARD_WEAPONS.every((w) => sourcesOf(w.id).length > 0), YARD_WEAPONS.filter((w) => !sourcesOf(w.id).length));
  const finds = (Object.keys(MOBS) as MobKind[]).flatMap((mob) => Array.from({ length: 300 }, () => rollFound(mob, 8)));
  check('every find is a real weapon with as many traits as its rarity', finds.every((f) => weaponOf(f).damage > 0 && f.traits.length === f.rarity && new Set(f.traits).size === f.rarity));
  check('golden enemies carry nothing common', Array.from({ length: 200 }, () => rollFound('hauler', 5, 1)).every((f) => f.rarity > 0));
}
{
  // Finds: two early ones, and money instead of weapons when the hold is full
  const progress = newProgress('vector_dragoon');
  const zone = new HuntingZoneController(progress);
  const engine = zone.createEngine();
  const kill = (n: number) => zone.mobs.filter((m) => !m.isDestroyed).slice(0, n).forEach((m) => {
    engine.applyDamage(engine.player, m, 99999, 'phaser_beam', { ...engine.player.position });
    zone.update(1 / 60, engine);
  });
  kill(9);
  check('two weapons in the first kills', progress.finds >= 2, progress.finds);
  progress.weapons.push(...Array.from({ length: HOLD }, (_, i): Found => ({ id: `f${i}`, kind: 'beam', rarity: 0, bonus: 0, traits: [] })));
  const [count, { credits }] = [progress.weapons.length, { ...progress }];
  (zone as any).stow(rollFound('ray', 1));
  check('a full hold sells what does not fit', progress.weapons.length === count && progress.credits > credits);
}
{
  // The shop at the outpost
  const progress = { ...newProgress('vector_dragoon'), level: 4 };
  const zone = new HuntingZoneController(progress);
  const engine = zone.createEngine();
  const shop = shopOf(progress);
  const kinds = shop.stock.map((w) => w.kind);
  check('the shop has six different weapons, one of them rare, the cheapest first',
    new Set(kinds).size === 6 && shop.stock.filter((w) => w.rarity === 2).length === 1 && shop.stock.every((w, i, all) => !i || costOf(all[i - 1]) <= costOf(w)), shop.stock);
  const [cheap, , , , , dear] = shop.stock;
  check('nothing is sold without credits', buy(progress, dear.id) === null && progress.weapons.length === 3 && shop.stock.length === 6);
  progress.credits = costOf(cheap) + 5;
  check('a sale costs what it says', buy(progress, cheap.id) === cheap && progress.credits === 5 && progress.weapons.includes(cheap) && !shop.stock.includes(cheap), progress.credits);
  check('and cannot be repeated', buy(progress, cheap.id) === null && progress.credits === 5);
  progress.credits = 9999;
  const hold = progress.weapons;
  progress.weapons = [...hold, ...Array.from({ length: HOLD }, () => forge('beam', 1, 0))];
  check('a full hold buys nothing', buy(progress, dear.id) === null && progress.credits === 9999 && !!whyNot(progress, dear));
  progress.weapons = hold;
  shop.kept = dear.id;
  progress.kills += SHOP.every - 1;
  check('the offers stay for a while', shopOf(progress) === shop);
  progress.kills++;
  const next = shopOf(progress);
  check('then come new ones, but the kept one stays', next !== shop && next.stock.length === 6 && next.stock.includes(dear) && next.kept === dear.id && next.stock.filter((w) => shop.stock.includes(w)).length === 1 && new Set(next.stock.map((w) => w.kind)).size === 6, next);
  check('buying to sell never pays', YARD_WEAPONS.every((w) => [1, 5, 10].every((level) => [0, 1, 2].every((rarity) => { const item = forge(w.id, level, rarity); return costOf(item) > 3 * priceOf(item); }))));
  zone.update(1 / 60, engine);
  check('the shop is open at the outpost', zone.player.safe && zone.canBuy);
  engine.player.position.x = 200;
  zone.update(1 / 60, engine);
  check('and nowhere else', !zone.player.safe && !zone.canBuy);
}
{
  // Engines and shields: another way to fly, never simply a better one
  const special = MODULES.filter((m) => m !== STANDARD[m.slot]);
  check('every engine and shield gives something and costs something', special.every((m) => m.gives && m.costs));
  check('and is either sold or built, for one price for all', special.every((m) => !!m.price !== !!m.built) && new Set(special.filter((m) => m.price).map((m) => m.price)).size === 1);
  check('every kind of enemy has one that is built from what it leaves', (Object.keys(MOBS) as MobKind[]).every((kind) => special.filter((m) => m.built?.from === kind).length === 1));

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
  const fly = (classId: string, fit: { engine?: string; shield?: string }) => {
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
}
{
  // Saves
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
  const { weapons, loadouts, finds, ...old } = { ...newProgress('sanctuary_support'), level: 5, credits: 77 };
  store['spacerpg.zone.v1'] = JSON.stringify(old);
  const loaded = loadProgress()!;
  new HuntingZoneController(loaded);
  check('a save from before weapons were found still loads', loaded?.level === 5 && loaded.credits === 77 && loadout(loaded).length === 4, loaded);
  loaded.weapons.push({ id: 'gone', kind: 'no such weapon', rarity: 0, bonus: 0, traits: [] });
  loaded.loadouts.sanctuary_support.left = 'gone';
  saveProgress(loaded);
  const again = loadProgress()!;
  shopOf(again);
  saveProgress(again);
  check('the shop is the same after a break', JSON.stringify(loadProgress()!.shop) === JSON.stringify(again.shop));
  again.shop!.stock[0].kind = 'no such weapon';
  saveProgress(again);
  check('a shop that makes no sense is filled anew', !loadProgress()!.shop);
  // Engines and shields used to be gear that only made numbers bigger
  store['spacerpg.zone.v1'] = JSON.stringify({ ...old, credits: 100, materials: { ray: 3, 'no such thing': 2 }, gear: { hull: { slot: 'hull', rarity: 0, bonus: 0.04 }, engine: { slot: 'engine', rarity: 1, bonus: 0.05 }, shield: { slot: 'shield', rarity: 1, bonus: 0.09 } }, fits: { sanctuary_support: { engine: 'gyro', shield: 'gyro' } }, modules: ['nonsense', 'comet', 'comet'] });
  const traded = loadProgress()!;
  check('old engine and shield gear becomes credits, once', traded.credits === 700 && traded.traded === 600 && Object.keys(traded.gear).join() === 'hull', traded);
  saveProgress(traded);
  check('really only once', loadProgress()!.credits === 700);
  check('slots only hold what fits there and belongs to the pilot', traded.modules.join() === 'comet' && traded.fits.sanctuary_support.engine === 'engine' && traded.fits.sanctuary_support.shield === 'shield' && Object.keys(traded.materials).join() === 'ray', traded);
  const prize = rollRewards('normal', 'Sunforged');
  check('a raid offers two pieces of gear and something new for a slot', prize.length === 3 && prize.filter((r) => r.piece).length === 2 && !!prize[2].module && !owns(traded, prize[2].module), prize);
  takeReward(prize[2]);
  check('which the pilot then has', loadProgress()!.modules.includes(prize[2].module!.id));
  saveProgress({ ...traded, modules: MODULES.map((m) => m.id) });
  check('or credits, for those who have everything', !!rollRewards('normal', 'Sunforged')[2].credits);
  check('weapons that no longer exist disappear', again.weapons.length === 4 && loadout(again).length === 3, again.loadouts);
}

console.log(failed ? `${failed} failed` : 'all fine');
if (failed) process.exitCode = 1;
