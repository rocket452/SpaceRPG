/**
 * Checks what makes the captains of Glass Moons heroes: levels, passives, ultimates, items, relics and rewards. Ends with an error if one fails.
 *
 *   npx tsx scripts/hero-check.ts
 */
import { soundManager } from '../src/audio/soundManager';
import { SIDES } from '../src/game/shieldRecharge';
import { COLOSSUS, WILD } from '../src/game/war/campData';
import { gap, health } from '../src/game/war/craft';
import { canRaise, type Hero, HERO, learn, MOST, raise, TRACKS, tune, upgradeOf, xpToNext } from '../src/game/war/heroes';
import { Fleet } from '../src/game/war/Fleet';
import { GATHER } from '../src/game/war/gathering';
import { ITEMS, itemById, itemsFor, ROOM } from '../src/game/war/items';
import { WORKS } from '../src/game/war/mason';
import { PASSIVE, PASSIVES } from '../src/game/war/passives';
import { RELIC, RELICS } from '../src/game/war/relics';
import { bountyOn, prizeFor, REWARD, worthFor } from '../src/game/war/rewards';
import { SIEGE } from '../src/game/war/siege';
import { Aegis, BLAST, DRONES, VOLLEY } from '../src/game/war/aegis';
import { Kestrel } from '../src/game/war/kestrel';
import { stepUltimate, ULTIMATE, ULTIMATES } from '../src/game/war/ultimates';
import { WarController } from '../src/game/war/WarController';
import { type CraftKind, type Side, WAR } from '../src/game/war/warData';
import { WAR_SHIPS } from '../src/game/war/warShips';
import type { ShipEntity } from '../src/types';

if (!soundManager.getMuted()) soundManager.toggleMute();
let failed = 0;
const check = (what: string, ok: boolean, found?: unknown) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok   ' : 'WRONG'} ${what}${ok || found === undefined ? '' : `: ${JSON.stringify(found)}`}`);
};
const near = (a: number, b: number, off = 0.02) => Math.abs(a - b) <= off * Math.max(1, Math.abs(b));

/** An empty corner of the map, and a few ships that stay where they are put. */
const HERE = { x: -300, z: -100 };
function arena(classId: string, level = 1, rival = 'vector_dragoon') {
  const war = new WarController(classId, 'even', { rival });
  const engine = war.createEngine();
  const me = war.player;
  let xp = 0;
  for (let l = 1; l < level; l++) xp += xpToNext(l);
  if (xp) learn(me, xp);
  const put = (ship: ShipEntity, x: number, z: number, way = 0) => {
    Object.assign(ship.position, { x: HERE.x + x, z: HERE.z + z });
    ship.rotation.y = way;
    ship.speed = ship.targetSpeed = 0;
    ship.waypoint = null;
  };
  put(me.ship, 0, 0);
  const add = (side: Side, kind: CraftKind, x: number, z: number) => {
    const ship = war.add(kind, side, { x: HERE.x + x, z: HERE.z + z }, side === 'tide' ? 0 : Math.PI);
    ship.craft!.order = { do: 'wait', at: { x: ship.position.x, z: ship.position.z } };
    return ship;
  };
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 20) engine.update(1 / 20);
  };
  return { war, engine, me, rival: war.heroes[1], put, add, run };
}
const letGo = (war: WarController) => (war.player.ship.targetId = null);
const strength = (s: ShipEntity) => s.hull + SIDES.reduce((sum, k) => sum + s.shields[k].current, 0);
const own = (hero: Hero, id: string, grade = 1) => {
  hero.items.push({ id, grade });
  tune(hero);
};

// ---------------------------------------------------------------- Aegis
{
  const scene = (foeAt?: [number, number], level = 1) => {
    const all = arena('drone_tender', level);
    const aegis = all.me.tricks as Aegis;
    const foe = foeAt && all.add('cinder', 'cruiser', ...foeAt);
    if (foe) {
      foe.hull = foe.maxHull = 9000;
      foe.craft!.muted = 1e9;
      all.me.ship.targetId = foe.id;
    }
    /** As many drones as wanted, in their places. */
    const crew = (many: number, seconds = 5) => {
      for (let i = 0; i < many; i++) {
        Object.assign(aegis, { stock: 3, skillLeft: 0 });
        all.war.useSkill(all.engine);
      }
      all.run(seconds);
      aegis.specialLeft = 0;
    };
    const shots = () => all.engine.projectiles.filter((p) => p.straight);
    return { ...all, aegis, foe: foe!, crew, shots };
  };
  {
    const { war, engine, aegis, run } = scene();
    check('three charges at the start', aegis.stock === DRONES.charges && !aegis.drones.length);
    check('one drone for each press', war.useSkill(engine) && aegis.drones.length === 1 && aegis.stock === 2);
    war.useSkill(engine);
    check('and a short wait before the next', aegis.drones.length === 1 && aegis.skillLeft > 1 && aegis.skillLeft < 4, aegis.skillLeft);
    run(2.1);
    war.useSkill(engine);
    run(2.1);
    war.useSkill(engine);
    check('three in a row', aegis.drones.length === 3 && aegis.stock < 1, [aegis.drones.length, aegis.stock]);
    run(2.1);
    war.useSkill(engine);
    check('then none is ready', aegis.drones.length === 3);
    run(DRONES.build - 6);
    check('until the next one is built', aegis.stock >= 1 && war.useSkill(engine) && aegis.drones.length === 4, aegis.stock);
    run(DRONES.build * 3 + 3);
    check('it never holds more than three', aegis.stock === DRONES.charges);
    for (let i = 0; i < 4; i++) {
      war.useSkill(engine);
      run(2.1);
    }
    check('and no more than six fly', aegis.drones.length === DRONES.most, aegis.drones.length);
  }
  {
    const { aegis, crew, run } = scene();
    crew(4);
    aegis.stock = 3;
    check('nobody comes back while all charges are full', !aegis.recall() && aegis.crew.length === 4);
    aegis.stock = 1;
    aegis.drones[2].hp *= 0.3;
    aegis.drones[1].hp *= 0.6;
    const hurt = aegis.drones[2];
    check('T calls the most damaged drone back', aegis.recall() && hurt.job === 'home' && aegis.crew.length === 3);
    const before = aegis.stock;
    run(1.5);
    check('which gives back part of a charge', !aegis.drones.includes(hurt) && near(aegis.stock - before, DRONES.back + 1.5 / aegis.buildTime, 0.03), aegis.stock - before);
    aegis.recall();
    check('then the next one', aegis.drones[1].job === 'home');
  }
  {
    // Without a target: a row ahead that looks where the ship looks
    const { war, engine, me, aegis, crew, shots, run, add } = scene();
    me.ship.rotation.y = 0.8;
    crew(5);
    const turn = (d: { x: number; z: number }) => Math.atan2(d.x - me.ship.position.x, d.z - me.ship.position.z) - 0.8;
    check('without a target they fly in a row ahead', aegis.drones.every((d) => Math.abs(turn(d)) < 1.1 && near(d.heading, 0.8, 0.03)), aegis.drones.map((d) => [turn(d), d.heading]));
    const friend = add('tide', 'cruiser', Math.sin(0.8) * 35, Math.cos(0.8) * 35);
    const lone = add('cinder', 'cruiser', Math.sin(0.8) * 62, Math.cos(0.8) * 62);
    friend.craft!.muted = lone.craft!.muted = 1e9;
    const [mine, theirs] = [strength(friend), strength(lone)];
    me.ship.targetId = null;
    check('Q fires one torpedo for each drone', war.useSpecial(engine) && shots().length === 5);
    check('straight ahead', shots().every((p) => near(Math.atan2(p.velocity.x, p.velocity.z), 0.8, 0.03)));
    const ways = shots().map((p) => Math.atan2(p.velocity.x, p.velocity.z));
    run(0.7);
    check('and they never turn', shots().every((p) => ways.some((w) => near(w, Math.atan2(p.velocity.x, p.velocity.z), 1e-6))));
    run(1.2);
    check('they hit an enemy who is no target, and no friend', strength(lone) < theirs && strength(friend) >= mine, [theirs - strength(lone), mine - strength(friend)]);
    check('the rest is gone after its way', !shots().length);
    check('and Q takes a while', !war.useSpecial(engine) && aegis.specialLeft > 5);
  }
  {
    // Around a target: close together, with their noses at it
    const { war, engine, aegis, foe, crew, run } = scene([0, 60]);
    crew(5, 8);
    const ways = aegis.drones.map((d) => Math.atan2(d.x - foe.position.x, d.z - foe.position.z));
    check('they look at their target', aegis.drones.every((d) => d.mark === foe), aegis.drones.map((d) => d.mark?.id));
    check('from about the same side', Math.max(...ways.map((w) => Math.abs(Math.atan2(Math.sin(w - ways[2]), Math.cos(w - ways[2]))))) < 0.8, ways);
    const volley = (open: boolean) => {
      SIDES.forEach((s) => (foe.shields[s].current = foe.shields[s].max = open ? 0 : 5000));
      foe.hull = 9000;
      aegis.specialLeft = 0;
      aegis.drones.forEach((d) => (d.reload = 9));
      const before = strength(foe);
      war.useSpecial(engine);
      run(1.2);
      return before - strength(foe);
    };
    const [closed, open] = [volley(false), volley(true)];
    check('a shield stops most of a torpedo', near(closed / open, VOLLEY.on.shield, 0.12), [closed, open]);
    check('all of them hit', near(open, VOLLEY.damage[1] * 5 * aegis['hero'].damage, 0.08), open);
    const start = ways[2];
    run(4);
    const now = Math.atan2(aegis.drones[2].x - foe.position.x, aegis.drones[2].z - foe.position.z);
    check('they go round it', Math.abs(Math.atan2(Math.sin(now - start), Math.cos(now - start))) > 0.8);
    letGo(war);
    run(4);
    check('and come back once the target is let go', aegis.drones.every((d) => Math.hypot(d.x - war.player.ship.position.x, d.z - war.player.ship.position.z) < 30));
  }
  {
    const { war, me, aegis, foe, crew, run } = scene([0, 60], 6);
    raise(me, 'ultimate');
    crew(4, 6);
    SIDES.forEach((s) => (foe.shields[s].current = 0));
    aegis.stock = 0;
    aegis.drones.forEach((d) => (d.reload = 9));
    const before = foe.hull;
    check('F sends them into the target', war.useUltimate() && aegis.stock === DRONES.charges);
    run(2);
    check('where they blow up', !aegis.drones.length && before - foe.hull > 3.5 * BLAST.damage[1], [aegis.drones.length, before - foe.hull]);
    me.ult.wait = 0;
    check('it needs drones', !war.useUltimate() && !me.ult.wait);
  }
  {
    // Armed enemies shoot at the drone closest to them
    const { aegis, foe, crew, run, me, war, put } = scene([0, 60]);
    crew(3, 5);
    foe.craft!.muted = 0;
    run(3);
    check('enemies shoot at them, one at a time', new Set(aegis.drones.map((d) => Math.round(d.hp))).size > 1 && aegis.drones.some((d) => d.hp < d.most), aegis.drones.map((d) => d.hp));
    letGo(war);
    put(me.ship, 0, -260);
    run(6);
    check('they keep up with a ship that jumps', aegis.drones.every((d) => Math.hypot(d.x - me.ship.position.x, d.z - me.ship.position.z) < 40));
    aegis.lose();
    check('and are lost with it, but the next ship has all charges', !aegis.drones.length && aegis.stock === DRONES.charges);
  }
}

// ---------------------------------------------------------------- Kestrel
{
  const { me } = arena('tactical_kestrel');
  const k = me.tricks as Kestrel;
  const s = me.ship;
  check('Kestrel has a reinforced bow and vulnerable stern', s.maxHull === 600 && s.shields.front.max === 145 && s.shields.back.max === 85);
  s.targetSpeed = 8.5;
  check('weapons start hot', near(s.reloadRate!, 1.15) && near(s.rechargeRate!, 0.65));
  check('routing locks for three seconds', k.skill() && !k.skill() && near(s.rechargeRate!, 1.4) && near(k.protection, 0.9));
  k.step(3);
  check('engine routing keeps half throttle', k.skill() && near(s.shipClass.maxSpeed, 17 * 1.12) && near(s.targetSpeed, s.shipClass.maxSpeed / 2));
  k.step(3);
  check('reverse routing restores the original hull', k.skill(true) && k.mode === 'Shields' && near(s.shipClass.maxSpeed, 17) && near(s.targetSpeed, 8.5));
}
{
  const { war, me, add } = arena('tactical_kestrel', 12);
  const k = me.tricks as Kestrel;
  const foe = add('cinder', 'cruiser', 0, 40);
  const other = add('cinder', 'cruiser', 9, 40);
  const friend = add('tide', 'cruiser', -8, 40);
  const start = strength(friend);
  raise(me, 'passive');
  me.ship.targetId = foe.id;
  for (let i = 0; i < 6; i++) war.hit(me, foe, 1, 'phaser_beam');
  check('Fire Control caps at five on one target', k.stacks === 5 && k.bonus === 15 && near(k.power(foe) / k.power(other), 1.15));
  me.ship.targetId = other.id;
  k.step(0.1);
  check('switching targets clears Fire Control', !k.stacks);
  war.hit(me, other, 1, 'heavy_cannon');
  check('the cannon starts a new lock', k.stacks === 1);
  k.step(6.1);
  check('six seconds without a hit loses the lock', !k.stacks);
  k.beginAim();
  k.releaseAim();
  k.step(0.4);
  check('concussion travels down the bow and cannot be fired twice', !!k.missile && !k.special() && !foe.concussion);
  k.step(0.5);
  check('splash slows for half the time and spares friends', !k.missile && foe.concussion === 2 && other.concussion === 1 && !friend.concussion && strength(friend) === start);
  while (raise(me, 'ultimate'));
  k.route('Shields');
  me.ship.shields.front.current = 0;
  me.ship.weapons[0].currentCooldown = 1.5;
  check('Overdrive activates every system', war.useUltimate() && me.ult.left === 16 && k.stacks === 5 && me.ship.reloadRate! > 1 && me.ship.rechargeRate! > 1 && me.ship.shipClass.maxSpeed > 17);
  check('Overdrive repairs shields without reloading guns', near(me.ship.shields.front.current, me.ship.shields.front.max / 5) && me.ship.weapons[0].currentCooldown === 1.5);
  stepUltimate(war, me, 17);
  k.step(0.1);
  check('Overdrive returns to the selected mode', !k.overdrive && k.mode === 'Shields' && near(me.ship.reloadRate!, 0.85) && near(me.ship.shipClass.maxSpeed, 17));
}

// ---------------------------------------------------------------- Levels and points
{
  const { me } = arena('raider_magpie');
  const [hull, shield, damage, stream] = [me.ship.maxHull, me.ship.shields.front.max, me.damage, me.ship.recharge!.stream];
  learn(me, xpToNext(1) * 1.0001);
  check('a level gives a point', me.level === 2 && me.points === 2);
  for (let l = 2; l < 10; l++) learn(me, xpToNext(l));
  check('nine levels add up from the first', me.level === 10 && near(me.ship.maxHull / hull, 1.63) && near(me.ship.shields.front.max / shield, 1.54) && near(me.damage / damage, 1.36) && near(me.ship.recharge!.stream / stream, 1.27),
    [me.level, me.ship.maxHull / hull, me.damage / damage]);
  const open = (level: number) => {
    const { me: hero } = arena('raider_magpie', level);
    let n = 0;
    while (raise(hero, 'ultimate')) n++;
    return n;
  };
  check('an ultimate opens at 6, 9 and 12', [5, 6, 8, 9, 11, 12].map(open).join() === '0,1,1,2,2,3', [5, 6, 8, 9, 11, 12].map(open));
  const { me: top } = arena('siege_harrow', 12);
  while (TRACKS.some((t) => raise(top, t)));
  check('twelve levels are not enough for everything', top.points === 0 && TRACKS.reduce((sum, t) => sum + top.ranks[t], 0) < TRACKS.reduce((sum, t) => sum + MOST[t], 0) && top.ranks.rally === 3, top.ranks);
  check('no more after the last level', !learn(top, 99999) && top.level === HERO.maxLevel && !canRaise(top, 'skill'));
  const able = WAR_SHIPS.filter((s) => !s.plain);
  check('every ship has a passive and an ultimate of its own', new Set(able.map((s) => ULTIMATES[s.classId].name)).size === able.length && new Set(able.map((s) => PASSIVES[s.classId].name)).size === able.length);
  const texts = able.flatMap((s) => TRACKS.flatMap((t) => Array.from({ length: MOST[t] }, (_, i) => upgradeOf(s, t).text(i + 1))));
  check('every rank says what it does', texts.every((t) => t.length > 20 && !/undefined|NaN/.test(t)), texts.filter((t) => /undefined|NaN/.test(t)));
}

// ---------------------------------------------------------------- Ultimates
{
  const { war, me, put, add, run } = arena('vanguard_brawler', 6);
  check('nothing happens before it is learned', !war.useUltimate() && me.ult.left === 0);
  raise(me, 'ultimate');
  const [inside, outside] = [add('tide', 'cruiser', 20, 0), add('tide', 'cruiser', 90, 0)];
  check('the Fortress opens', war.useUltimate() && me.ult.left === ULTIMATE.fortress.time[1] && !war.useUltimate());
  run(0.4);
  check('it protects the ships in it, and nobody else', inside.craft!.shelter < 0.6 && outside.craft!.shelter === 1, [inside.craft!.shelter, outside.craft!.shelter]);
  inside.shields.front.current = 0;
  run(2);
  check('and brings their shields back', inside.shields.front.current > 4, inside.shields.front.current);
  run(8);
  check('then it is gone, and takes a while', me.ult.left === 0 && me.ult.wait > 90 && inside.craft!.shelter === 1, me.ult);
  put(me.ship, 0, 0);
}
{
  const { war, me, run } = arena('vector_dragoon', 6);
  raise(me, 'ultimate');
  const { maxSpeed, turnRate } = me.ship.shipClass;
  war.useUltimate();
  check('Overdrive makes a Wisp faster', near(me.ship.shipClass.maxSpeed / maxSpeed, 1.4) && near(me.ship.shipClass.turnRate / turnRate, 1.45));
  me.ship.weapons[0].currentCooldown = 3;
  run(1);
  check('and its guns load faster', me.ship.weapons[0].currentCooldown < 1.6, me.ship.weapons[0].currentCooldown);
  run(9.5);
  check('and leaves nothing behind', me.ship.shipClass.maxSpeed === maxSpeed && !me.usual, me.ship.shipClass.maxSpeed);
  me.ult.wait = 0;
  war.useUltimate();
  war['fall'](me, war.heroes[1].ship);
  check('not even when the ship is lost', me.ship.shipClass.maxSpeed === maxSpeed && me.ult.left === 0);
}
{
  const { war, me, put, add, run } = arena('sanctuary_support', 6);
  raise(me, 'ultimate');
  const hurt = add('tide', 'battleship', 20, 0);
  hurt.hull = 300;
  const xp = me.xp;
  war.useUltimate();
  put(me.ship, 0, -200);
  run(6);
  check('the Restoration stays where it was opened', gap(me.ult.at, HERE) < 1 && hurt.hull > 390, hurt.hull);
  check('and is paid for', me.mended > 0 && (me.xp > xp || me.owed > 0));
}
{
  const { war, me, add, run } = arena('works_mason', 6);
  raise(me, 'ultimate');
  const before = war.commanders.tide.armed.length;
  const foe = add('cinder', 'frigate', 0, 45);
  const full = strength(foe);
  war.useUltimate();
  const drones = war.crafts.tide.filter((s) => s.craft!.kind === 'drone');
  check('the Mobile Yard launches drones that the commander does not count', drones.length === 3 && war.commanders.tide.armed.length === before);
  run(8);
  check('they fight', foe.isDestroyed || strength(foe) < full - 40, strength(foe));
  run(18.5);
  check('and leave', !war.crafts.tide.some((s) => s.craft!.kind === 'drone'));
}
{
  const { war, me, rival, put, add, run } = arena('raider_magpie', 6);
  raise(me, 'ultimate');
  const [foe, turret] = [add('cinder', 'cruiser', 0, 34), add('cinder', 'turret', 20, 40)];
  put(rival.ship, -30, 20);
  const friend = add('tide', 'cruiser', 8, 10);
  const full = strength(friend);
  war.useUltimate();
  const loads = rival.ship.weapons[0].currentCooldown;
  run(1.7);
  check('in a Blackout nobody around shoots', strength(friend) === full && foe.craft!.muted > 0 && turret.craft!.muted > 0 && loads > 1.5, [full - strength(friend), loads]);
  check('and nobody sees the Magpie', me.slip > 0 && !war.canSee('cinder', me.ship));
  run(7);
  check('then they shoot again', strength(friend) < full && !(foe.craft!.muted > 0), full - strength(friend));
}
{
  const { war, me, add, run } = arena('siege_harrow', 6);
  raise(me, 'ultimate');
  const station = add('cinder', 'lab', 0, 100);
  me.ship.targetId = station.id;
  const full = strength(station);
  check('a Barrage goes to a target far away', war.useUltimate() && me.ult.shells.every((s) => gap(s, station.position) < ULTIMATE.barrage.spread));
  run(1);
  check('the shells take a moment', strength(station) === full);
  run(5);
  check('and then they hit hard', full - strength(station) > 600 && me.ult.left === 0, full - strength(station));
}
{
  const { war, me, rival, put, add, run } = arena('guard_rampart', 6);
  raise(me, 'ultimate');
  const friend = add('tide', 'frigate', 6, 30);
  const foes = [add('cinder', 'cruiser', 0, 50), add('cinder', 'cruiser', 14, 50)];
  put(rival.ship, 30, 30);
  run(0.8);
  const before = war['shelterOf'](me);
  war.useUltimate();
  run(1.2);
  check('everybody has to shoot at the Rampart', foes.every((f) => f.craft!.foe === me.ship) && rival.drawn?.to === me.ship && !friend.isDestroyed, foes.map((f) => f.craft!.foe?.id));
  check('it takes much less meanwhile', near(war['shelterOf'](me) / before, 0.45));
  const one = foes[0];
  const had = strength(one);
  war['strike'](one, me.ship, 200, one.position);
  check('and throws a part of it back', strength(one) < had - 10, had - strength(one));
  run(7);
  check('until it is over', foes.every((f) => f.craft!.drawn!.until < war.time));
}

{
  const { war, me, rival, put, add, run } = arena('carrier_osprey', 6);
  const foe = add('cinder', 'cruiser', 0, 60);
  put(rival.ship, 0, 400);
  me.ship.targetId = null;
  raise(me, 'ultimate');
  check('Swarm Protocol needs a target, and costs nothing without one', !war.useUltimate() && !me.ult.wait);
  me.ship.targetId = foe.id;
  check('it launches six reserve drones', war.useUltimate() && me.air!.flights.length === 2 && [...me.air!.airborne()].filter(p => p.reserve).length === 6 && me.air!.active === ULTIMATE.deploy.time[1]);
  const had = strength(foe);
  run(6);
  check('they hurt the target', strength(foe) < had - 20, had - strength(foe));
  const { rebuild, power } = me.air!;
  me.ranks.passive = 2;
  check('Hangars make aircraft stronger and replace them sooner', me.air!.rebuild < rebuild && me.air!.power > power);
}

{
  const { me, rival, put, add } = arena('carrier_osprey');
  put(rival.ship, 0, 400);
  const target = add('cinder', 'cruiser', 0, 65);
  me.ship.targetId = target.id;
  const air = me.air!;
  air.launch('bombers', Math.PI);
  for (let i = 0; i < 110; i++) air.update(0.05);
  check('Bravo can hit the back while the carrier faces the front', target.shields.back.current < target.shields.back.max && target.shields.front.current === target.shields.front.max);
  const modules = itemsFor(me.setup.classId).filter(i => i.only?.includes(me.setup.classId));
  check('all eight drone modules are for Osprey, and two of them for the Aegis as well', modules.length === 8 && modules.filter(i => i.only?.length === 1).length === 6 && itemsFor('drone_tender').filter(i => i.only).length === 2);
}

for (const [rank, level, time, wait] of [[2, 9, 20, 105], [3, 12, 25, 90]]) {
  const { war, me, add } = arena('carrier_osprey', level);
  for (let i = 0; i < rank; i++) raise(me, 'ultimate');
  for (let i = 0; i < 3; i++) { raise(me, 'skill'); raise(me, 'special'); }
  const air = me.air!;
  check('wing upgrades expand both squadrons', air.alpha.planes.length === 6 && air.bravo.planes.length === 3);
  me.ship.targetId = add('cinder', 'cruiser', 0, 60).id;
  check(`Swarm Protocol rank ${rank} changes duration and cooldown`, war.useUltimate() && air.active === time && me.ult.wait === wait);
}

// ---------------------------------------------------------------- Passives
{
  const { war, me, add, run } = arena('vanguard_brawler', 3);
  raise(me, 'passive');
  const alone = war['shelterOf'](me);
  [0, 1, 2, 3, 4, 5].forEach((i) => add('cinder', 'frigate', -25 + i * 10, 48));
  run(0.3);
  check('a Meridian among enemies stands firm', me.pressed === PASSIVE.firm.most && war['shelterOf'](me) < alone, me.pressed);
}
{
  const { war, me, add } = arena('vector_dragoon', 3);
  const foe = add('cinder', 'battleship', 0, 30);
  foe.maxHull = 1e6;
  const hit = () => {
    foe.shields.front.current = 0;
    foe.hull = foe.maxHull;
    return Array.from({ length: 30 }, () => war.hit(me, foe, 40, 'phaser_beam')).reduce((a, b) => a + b, 0);
  };
  const before = hit();
  raise(me, 'passive');
  check('a Wisp sees the broken side', near(hit() / before, 1.18, 0.05));
}
{
  const { war, me, add, run } = arena('sanctuary_support', 3);
  raise(me, 'passive');
  const [close, far] = [add('tide', 'battleship', 30, 0), add('tide', 'battleship', 0, -100)];
  [close, far].forEach((s) => {
    s.hull = 500;
    s.craft!.lastHit = war.time + 99;
  });
  run(4);
  check('ships near a Solace repair themselves', close.hull > 509 && far.hull === 500, [close.hull, far.hull]);
}
{
  const { war, me, add } = arena('raider_magpie', 3);
  raise(me, 'passive');
  me.tricks!.skillLeft = me.tricks!.specialLeft = 9;
  const credits = me.credits;
  war.hit(me, add('cinder', 'frigate', 0, 20), 5000, 'phaser_beam');
  check('a Magpie is ready sooner after every ship, and paid better', me.tricks!.skillLeft === 7 && me.tricks!.specialLeft === 7 && me.credits - credits === Math.round(Math.round(55 * 0.4) * 1.15), me.credits - credits);
}
{
  const { war, me, add } = arena('siege_harrow', 3);
  const total = (far: number) => {
    const foe = add('cinder', 'battleship', 0, far);
    return Array.from({ length: 25 }, () => {
      foe.hull = foe.maxHull;
      return war.hit(me, foe, 40, 'phaser_beam');
    }).reduce((a, b) => a + b, 0);
  };
  raise(me, 'passive');
  check('a Harrow hits harder from far away', near(total(60) / total(12), 1.14, 0.06));
}
{
  const { me, add, run } = arena('guard_rampart', 3);
  raise(me, 'passive');
  const [warship, miner] = [add('tide', 'cruiser', 20, 0), add('tide', 'miner', -20, 0)];
  run(0.4);
  check('a Rampart shares its armour with warships', near(warship.craft!.shelter, 1 - PASSIVE.shared.shelter[1]) && miner.craft!.shelter === 1, warship.craft!.shelter);
}
{
  const { me, add, run } = arena('works_mason', 3);
  raise(me, 'passive');
  const [miner, warship] = [add('tide', 'miner', -20, 0), add('tide', 'cruiser', 20, 0)];
  run(0.4);
  check('miners near a Mason work faster', near(miner.craft!.haste, 1.25) && miner.craft!.haste === warship.craft!.haste);
}

// ---------------------------------------------------------------- Items
{
  const { war, me, add, put, run } = arena('vanguard_brawler');
  check('the overcharger is only for ships that carry crystal', itemsFor('works_mason').length === itemsFor('siege_harrow').length + 1 && itemsFor('raider_magpie').some((i) => i.id === 'dig'));
  put(me.ship, 300, -300);
  me.docked = true;
  me.credits = 9999;
  check('and nobody else can buy it', !war.buy(me, itemById('dig')) && war.buy(me, itemById('optics')));
  me.items = [];
  put(me.ship, 0, 0);

  own(me, 'rescue');
  const foe = add('cinder', 'cruiser', 0, 30);
  me.ship.shields.front.current = 1;
  war['strike'](foe, me.ship, 40, me.ship.position);
  check('an emergency capacitor brings a side back', near(me.ship.shields.front.current / me.ship.shields.front.max, 0.5) && me.rescueWait > 40, me.ship.shields.front);
  me.ship.shields.front.current = 1;
  war['strike'](foe, me.ship, 40, me.ship.position);
  check('but not twice in a row', me.ship.shields.front.current === 0);

  own(me, 'mirror', 3);
  const had = strength(foe);
  war['strike'](foe, me.ship, 100, me.ship.position);
  check('reflective plating hits whoever fired', near(had - strength(foe), 35, 0.12), had - strength(foe));
  foe.shields.front.current = 0;
  foe.hull = 5;
  const kills = me.kills;
  war['strike'](foe, me.ship, 100, me.ship.position);
  check('and can finish them off', foe.isDestroyed && me.kills === kills + 1);

  own(me, 'phase');
  const other = add('cinder', 'cruiser', 0, 90);
  me.ship.shields.front.current = 0;
  war['strike'](other, me.ship, 20, me.ship.position);
  const whole = strength(me.ship);
  war['strike'](other, me.ship, 100, me.ship.position);
  check('once the hull is hit, a phase drive lets everything else pass', me.phased > 0 && strength(me.ship) === whole, whole - strength(me.ship));
  run(1.5);
  war['strike'](other, me.ship, 100, me.ship.position);
  check('for a moment', strength(me.ship) < whole);
  own(me, 'stall');
  const craft = other.craft!;
  other.shields.front.current = other.shields.front.max;
  war.hit(me, other, 10, 'pulse');
  check('stall rounds do nothing against a shield', !(craft.stalled > 0) && !me.stallWait);
  other.shields.front.current = 0;
  other.hull = other.maxHull;
  war.hit(me, other, 10, 'pulse');
  check('they stop the engines behind it, now and then', craft.stalled > 0 && near(me.stallWait, 13), [craft.stalled, me.stallWait]);
  const guns = me.ship.weapons.length;
  check('no item brings a gun of its own', ITEMS.every((i) => (own(me, i.id, 3), me.ship.weapons.length === guns)));
  check('a ship has four rooms', ROOM === 4 && ITEMS.every((i) => i.prices.length === 3));
}
{
  const { me, war, add, run } = arena('vector_dragoon');
  own(me, 'banner', 2);
  const mate = add('tide', 'cruiser', 30, 0);
  run(0.4);
  check('a standard leads and protects the fleet', near(mate.craft!.lead, 1.17) && near(mate.craft!.shelter, 0.93), [mate.craft!.lead, mate.craft!.shelter]);
  const pay = () => {
    const before = me.credits;
    war.hit(me, add('cinder', 'cruiser', 0, 20), 9999, 'phaser_beam');
    return me.credits - before;
  };
  const usual = pay();
  own(me, 'loot', 3);
  check('a salvage computer finds more credits', near(pay() / usual, 1.85, 0.03));
}

// ---------------------------------------------------------------- Relics and the camps that have them
{
  const { war, me, add, run } = arena('vanguard_brawler');
  const camps = war.camps.sites.filter((s) => s.def.kind === 'rare');
  check('two packs of Relic Keepers, one for each half', camps.length === 2 && near(camps[0].def.x, -camps[1].def.x) && camps.every((c) => !c.mobs.length && c.back === WILD.rare));
  war.time = WILD.rare;
  run(0.5);
  check('they come after four minutes', camps.every((c) => c.mobs.length === 4), camps.map((c) => c.mobs.length));
  Object.assign(me.ship.position, { x: camps[0].def.x, z: camps[0].def.z + 30 });
  [...camps[0].mobs].forEach((m) => war.camps.lost(m, me.ship));
  check('whoever clears one finds a relic', me.relics.length === 1 && me.relic === me.relics[0] && !war.heroes[1].relics.length, me.relics);
  for (let i = 0; i < 9; i++) war.grant(me);
  check('no relic twice, and only one on board', me.relics.length === RELICS.length && new Set(me.relics).size === RELICS.length && me.relic === me.relics[0]);

  Object.assign(me.ship.position, HERE);
  const [first, second] = [add('cinder', 'battleship', 0, 30), add('cinder', 'battleship', 20, 30)];
  war.carry(me, 'lens');
  const had = strength(second);
  war.hit(me, first, 100, 'phaser_beam');
  check('a Twin Lens hits a second enemy', near(had - strength(second), 100 * me.damage * 0.4, 0.08), had - strength(second));
  war.carry(me, 'heart');
  me.ship.shields.front.current = 0;
  me.ship.hull = me.ship.maxHull * 0.27;
  war['strike'](first, me.ship, me.ship.maxHull * 0.05, me.ship.position);
  check('a Glass Heart brings half of the hull back', me.ship.hull > me.ship.maxHull * 0.6 && me.heartWait === RELIC.heartWait, me.ship.hull / me.ship.maxHull);
  war.carry(me, 'crown');
  const { mined } = war.commanders.tide;
  first.hull = 1;
  first.shields.front.current = 0;
  war.hit(me, first, 100, 'phaser_beam');
  check('a Pirate Crown pays the fleet', war.commanders.tide.mined - mined === RELIC.crown, war.commanders.tide.mined - mined);
}

// ---------------------------------------------------------------- The Glass Colossus
{
  const { war, engine, me, add, run } = arena('vanguard_brawler');
  const { camps, commanders } = war;
  check('everybody can see when the Colossus wakes', near(camps.due, COLOSSUS.first) && camps.lair.x === -96);
  ([['cinder', 'battleship'], ['tide', 'cruiser']] as const).forEach(([side, kind]) => Array.from({ length: 9 }, (_, i) => add(side, kind, 200 + i * 20, side === 'tide' ? -300 : 420)).forEach((s) => commanders[side].guard.join(s)));
  war.time = COLOSSUS.first - GATHER.call - 1;
  const spoken: string[] = [];
  const listen = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.5) {
      run(0.5);
      war.messages.forEach((m) => spoken.includes(m.text) || spoken.push(m.text));
    }
  };
  check('nobody gathers before the call', !commanders.tide.gathering.stand);
  listen(3);
  const [weak, strong] = [commanders.tide.gathering, commanders.cinder.gathering];
  check('the stronger fleet takes it on, the weaker one lies in wait', strong.stand === 'take' && weak.stand === 'ambush', [strong.stand, weak.stand]);
  check('the commander says so, and it is on the map', spoken.some((t) => t.includes('wakes in') && t.includes('strike once')) && commanders.tide.intents.some((i) => i.kind === 'gather' && i.soon), spoken);
  listen(GATHER.call - GATHER.leave);
  check('the ships set out in time', !!commanders.tide.army?.post && !!commanders.cinder.army?.post, [commanders.tide.threat?.at.id, commanders.cinder.threat?.at.id, commanders.tide.guard.ships.length, commanders.cinder.guard.ships.length, camps.due]);
  camps.sites.find((s) => s.def.kind === 'great')!.back = war.time;
  run(0.6);
  const great = camps.colossus!;
  check('nothing pays before the last hit', !!great && camps.due === 0 && !camps.light);
  great.hull = 200;
  SIDES.forEach((k) => (great.shields[k].current = 0));
  camps.toll.cinder = 9000;
  Object.assign(me.ship.position, { x: great.position.x, z: great.position.z - 30 });
  for (let i = 0; i < 40 && !great.isDestroyed; i++) engine.applyDamage(me.ship, great, 60, 'phaser_beam');
  check('whoever hits it last has its light, even as a thief', camps.shining('tide') && camps.past[0].stolen && war.banner!.title.startsWith('You stole'), camps.past);
}

// ---------------------------------------------------------------- The Mason
{
  const { war, engine, me, put, add, run } = arena('works_mason', 2);
  const works = me.works!;
  const fleet = war.commanders.tide;
  const moon = war.moons.find((m) => m.refinery && war.sideOf(m.refinery) === 'tide')!;
  const refinery = moon.refinery!;
  const beside = (s: ShipEntity) => Object.assign(me.ship.position, { x: s.position.x, z: s.position.z - s.craft!.def.room - 6 });
  me.ship.position.x = moon.def.x;
  me.ship.position.z = moon.def.z - moon.rim - 15;
  works.load = works.hold - 1;
  const { maxSpeed } = me.ship.shipClass;
  works.mine();
  run(1.5);
  check('mining stops when the hold is full', !works.digging && works.full && me.ship.shipClass.maxSpeed === maxSpeed);
  works.mine();
  run(40);
  check('and goes on if somebody wants it to, but then the ship is slow', near(works.load, works.hold * (1 + WORKS.over)) && near(me.ship.shipClass.maxSpeed / maxSpeed, 1 - WORKS.heavy), [works.load, me.ship.shipClass.maxSpeed]);
  refinery.craft!.founder = me.ship.id;
  refinery.craft!.earned = 0;
  beside(refinery);
  const { credits } = me;
  run(0.3);
  check('the first load from an own refinery is an occasion', !!war.banner?.title.startsWith('First crystal from') && me.credits - credits >= WORKS.first.pay, war.banner?.title);
  run(4);
  check('without the load it is as fast as before', works.load === 0 && me.ship.shipClass.maxSpeed === maxSpeed);
  check('the refinery knows what it brought in', refinery.craft!.earned >= 140 && works.founded[0] === refinery, refinery.craft!.earned);

  const yard = add('tide', 'shipyard', 0, 0);
  yard.craft!.making = { kind: 'cruiser', left: 17, total: 17 };
  // The commander may spend it at once, so what counts is where it goes
  let ships = 0;
  const earn = fleet.earn.bind(fleet);
  fleet.earn = (crystal, all) => {
    if (all === 'fleet') ships += crystal;
    earn(crystal, all);
  };
  works.load = 60;
  beside(yard);
  run(1.5);
  check('crystal straight into a yard makes it faster, and pays for ships', works.load === 0 && near(yard.craft!.making!.left, 17 - 1.5 - 6, 0.05) && near(ships, 60), [yard.craft!.making, ships]);

  fleet.purse.base = 100;
  fleet.purse.fleet = 40;
  Object.assign(fleet.saving, { base: 'Nothing to build', fleet: { what: 'Cruiser', cost: 125 } });
  const late = fleet.delayOf(130);
  check('it says what a turret would hold up', late?.what === 'Cruiser' && late.seconds > 0 && !fleet.delayOf(90), late);

  const raiders = Array.from({ length: 4 }, (_, i) => add('cinder', 'frigate', 0, 0));
  put(me.ship, 200, -200);
  const raid = new Fleet(war, 'cinder', 'raid', { x: refinery.position.x + 10, z: refinery.position.z + 240 });
  raiders.forEach((s, i) => {
    Object.assign(s.position, { x: refinery.position.x + i * 8, z: refinery.position.z + 240 });
    raid.join(s);
  });
  war.commanders.cinder.raid = raid;
  raid.attack(refinery);
  run(0.6);
  check('its stations see raiders from far away', works.alarm?.at === refinery && works.alarm.seconds > 5 && war.banner!.title.startsWith('Raiders') && fleet.threat?.at !== refinery, [works.alarm?.seconds, war.banner?.title]);
  void engine;
}

// ---------------------------------------------------------------- The end of a war
{
  const { war, me, rival, put, add, run } = arena('siege_harrow');
  const heart = war.command.cinder!;
  put(me.ship, 0, 200);
  const foe = add('tide', 'battleship', 0, 0);
  let [slow, full, back, stands] = [0, false, false, 0];
  for (let t = 0; t < 300 && !war.result; t += 0.05) {
    if (heart.hull < heart.maxHull * 0.46 && !stands && !rival.ship.isDestroyed) war['fall'](rival, me.ship);
    war['strike'](foe, heart, 900, heart.position);
    if (heart.hull < heart.maxHull * 0.9) slow += 0.05;
    if (war.siege.stands('cinder') > 0 && !stands) [stands, full, back] = [war.siege.stands('cinder'), heart.shields.port.current === heart.shields.port.max, rival.gone > 100 || !rival.ship.isDestroyed];
    run(0.05);
  }
  check('a command station does not fall in a few seconds, whatever hits it', slow > 38 && slow < 90 && !!war.result?.won, slow);
  check('it makes a last stand with full shields, and its captain is back', stands === SIEGE.stand.time && full && back, [stands, full, back]);
}
{
  const { war, run } = arena('siege_harrow');
  war.time = WAR.weary * 60 - 1;
  check('stations are as strong as ever until the sixteenth minute', war.siege.weakness === 1);
  run(2);
  check('then everybody is told', war.siege.weakness > 1 && war.banner!.title.includes('grow weak'), war.banner?.title);
  const army = new Fleet(war, 'cinder', 'army', { x: 0, z: -150 });
  Array.from({ length: 6 }, () => war.add('cruiser', 'cinder', { x: 0, z: -150 }, Math.PI)).forEach((s) => army.join(s));
  war.commanders.cinder.army = army;
  army.attack(war.command.tide!);
  run(0.6);
  check('a fleet that comes for the base is announced', war.banner!.title.startsWith('Their fleet comes') && /about \d+ seconds/.test(war.banner!.detail), war.banner);
}

// ---------------------------------------------------------------- One against two
{
  const war = new WarController('vanguard_brawler', 'even', { twinFangs: true });
  const engine = war.createEngine();
  check('both captains of Twin Fangs are heroes like the others', war.rivals.length === 2 && war.rivals.every((h) => PASSIVES[h.setup.classId] && ULTIMATES[h.setup.classId] && h.points === 1));
  war.rivals.forEach((h) => war['fall'](h, war.player.ship));
  const heart = war.command.cinder!;
  heart.hull = heart.maxHull * 0.46;
  for (let i = 0; i < 400 && !war.siege.stands('cinder'); i++) {
    war['strike'](war.player.ship, heart, 400, heart.position);
    engine.update(0.05);
  }
  engine.update(0.05);
  check('a last stand brings both of them back', war.siege.stands('cinder') > 0 && war.rivals.every((h) => !h.ship.isDestroyed));
}

// ---------------------------------------------------------------- What a victory is worth
{
  const { war, me, rival } = arena('vanguard_brawler', 4);
  const even = prizeFor(me, { ...rival, level: 4 } as Hero, true);
  const higher = prizeFor(me, { ...rival, level: 7 } as Hero, true);
  check('beating a higher captain teaches more', higher.xp - even.xp === 3 * (REWARD.captain.level + REWARD.above.xp), [even, higher]);
  rival.streak = 9;
  check('a streak puts a bounty on a captain', bountyOn(rival) === 9 && prizeFor(me, rival, true).credits > prizeFor(me, { ...rival, streak: 0 } as Hero, true).credits + 150);
  rival.items.push({ id: 'optics', grade: 2 });
  const { level } = rival;
  war['fall'](rival, me.ship);
  check('losing costs the streak, but no level and no item', rival.streak === 0 && rival.level === level && rival.items.length === 1 && me.streak === 1);
  check('weak creatures teach a strong captain less', worthFor({ ...me, level: 2 } as Hero, 1) === 1 && worthFor({ ...me, level: 8 } as Hero, 1) < 0.6 && worthFor({ ...me, level: 12 } as Hero, 1) === REWARD.weak.least);
  check('the ship is as good as new', health(me.ship) > 0.9);
}

console.log(failed ? `${failed} failed` : 'all fine');
process.exit(failed ? 1 : 0);
