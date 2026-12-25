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
  check('weapons that no longer exist disappear', again.weapons.length === 4 && loadout(again).length === 3, again.loadouts);
}

console.log(failed ? `${failed} failed` : 'all fine');
if (failed) process.exitCode = 1;
