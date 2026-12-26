/**
 * One ship against one common mob, without graphics: how long it takes, how safe it is and what flying well is worth.
 *
 *   npx tsx scripts/mob-sim.ts [fights] [Meridian|Wisp|Solace|all] [level] [loaded]
 *   PART=weapons npx tsx ...     what the torpedo knocks out: engines, weapons, shields, or none for a gun in its place
 *   ENGINE=gyro SHIELD=prow COIL=breach WEAVE=plated npx tsx ...     what is in the slots
 *
 * "careless" flies up, stops, points its nose and shoots. "dodger" also leaves marked ground. "flanker" flies round
 * behind the enemy while it cannot turn. Each fight starts whole. The last column is how many fights in a row,
 * with 12 seconds in between, a pilot gets through before the ship is lost (at most 8).
 */
import { pointNose, steerTo } from '../src/game/helm';
import { HuntingZoneController } from '../src/game/zone/HuntingZoneController';
import { inside } from '../src/game/zone/mobAi';
import { ZONE_SHIPS, zoneShipFor } from '../src/game/zone/zoneData';
import { newProgress } from '../src/game/zone/zoneProgress';
import { setMobLevel } from '../src/game/zone/zoneShips';
import type { ShipEntity } from '../src/types';
import { choosePart, chooseSlots, countKnocks, knocks, trigger, useSlots } from './trigger';

(globalThis as any).window ??= {}; // the sound manager looks for an audio context

const STEP = 1 / 30;
const REACT = 0.7; // seconds until a pilot answers to what the enemy does
type Style = 'careless' | 'dodger' | 'flanker';
type Spot = { x: number; z: number };
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const bearing = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);

interface Fight { time: number; won: boolean; left: number; behind: number; struck: number; backfires: number; charges: number }

function open(classId: string, level: number, loaded: boolean) {
  const zone = new HuntingZoneController({ ...newProgress(classId), level });
  (zone as any).gainXp = () => {}; // a new level repairs the ship, which would hide the damage
  const engine = zone.createEngine();
  choosePart(zone);
  chooseSlots(zone);
  // Only the enemy of this fight, and nobody who helps
  const foe = zone.mobs.find((m) => m.mob!.kind === 'hauler')!;
  zone.mobs.splice(0, zone.mobs.length, foe);
  zone.pilots.splice(1);
  engine.enemies = [foe];
  foe.mob!.camp = { ...foe.mob!.camp, levels: [level, level], respawn: 1e9 };
  let struck = 0;
  const deal = engine.applyDamage.bind(engine);
  engine.applyDamage = (...args: Parameters<typeof deal>) => {
    if (args[3] === 'mob_blast') struck++;
    deal(...args);
  };

  const share = (ship: ShipEntity) => (ship.hull + Object.values(ship.shields).reduce((s, a) => s + a.current, 0)) / (ship.maxHull + Object.values(ship.shields).reduce((s, a) => s + a.max, 0));

  const finger = trigger(0.45);

  const fight = (style: Style): Fight => {
    finger.reset();
    const me = zone.player;
    const { ship, setup } = me;
    do setMobLevel(foe); while (foe.mob!.loaded !== loaded);
    foe.isDestroyed = false;
    foe.position = { ...foe.mob!.home, y: 0 };
    foe.mob!.threat.clear();
    Object.assign(foe.mob!, { mode: 'idle', prey: null, cast: null, vent: 0, stagger: 0, age: 99 });
    const from = Math.random() * Math.PI * 2;
    ship.position = { x: foe.position.x + Math.sin(from) * 85, y: 0, z: foe.position.z + Math.cos(from) * 85 };
    ship.rotation.y = from + Math.PI;
    ship.targetId = foe.id;
    me.lastHit = -99;
    const result: Fight = { time: 0, won: false, left: 0, behind: 0, struck: 0, backfires: 0, charges: 0 };
    struck = 0;
    let begun = 0;
    let known = 0; // how long the charge has been seen
    let side: 1 | -1 = 1;
    let casting = false;
    const reach = setup.ranges - 6;

    for (let time = 0; time < 240; time += STEP) {
      engine.update(STEP);
      engine.effectEvents.length = 0;
      zone.floats.forEach((f) => { if (f.text.startsWith('Backfire')) result.backfires++; });
      countKnocks(zone);
      zone.floats.length = 0;
      zone.loot.length = 0;
      const mob = foe.mob!;
      if (foe.isDestroyed || ship.isDestroyed) {
        return { ...result, time: time - begun, won: foe.isDestroyed, left: ship.isDestroyed ? 0 : share(ship), struck, behind: result.behind / Math.max(1, time - begun) };
      }
      const far = gap(ship.position, foe.position);
      if (!begun && mob.mode === 'fight') begun = time;
      // Who goes for the back does not waste shots on the thick shield in front
      if (far < reach) finger.press(zone, engine, STEP, style === 'flanker' ? () => Math.abs(wrap(bearing(foe.position, ship.position) - foe.rotation.y)) < 0.79 : undefined);
      const angle = wrap(bearing(foe.position, ship.position) - foe.rotation.y); // where the ship is, seen from the enemy's bow
      if (Math.abs(angle) > 2.36) result.behind += STEP;
      if (style !== 'careless') useSlots(zone, engine);
      const { cast } = mob;
      if (cast && !casting) {
        result.charges++;
        known = 0;
        side = (Math.sign(wrap(bearing(ship.position, foe.position) - ship.rotation.y)) || 1) as 1 | -1;
        if (Math.abs(angle) > 0.3) side = -Math.sign(angle) as 1 | -1;
      }
      casting = !!cast;
      known += STEP;
      const helpless = known > REACT && (!!cast || mob.vent > 0);

      if (setup.classId === 'vector_dragoon') {
        const plasma = ship.plasmaCharge!;
        if (!plasma.isCharging && zone.skillWait() === 0 && far < reach) engine.startPlasmaCharge(ship);
        const off = Math.abs(wrap(bearing(ship.position, foe.position) - ship.rotation.y));
        if (plasma.isCharging && plasma.chargeTime > (style === 'careless' ? 0.6 : 1.35) && off < 0.3 && far < 48) engine.releasePlasmaCharge(ship, foe);
      } else if (style !== 'careless' && share(ship) < 0.75 && zone.skillWait() === 0) zone.useSkill(engine);

      if (style === 'careless') {
        if (far > reach * 0.7) steerTo(ship, foe.position, { stop: false });
        else {
          pointNose(ship, bearing(ship.position, foe.position));
          ship.targetSpeed = 0;
        }
        continue;
      }
      if (style === 'dodger') {
        const danger = cast && known > REACT && inside(cast, ship.position, 4);
        if (danger) {
          const out = Math.sign((ship.position.x - cast.x) * Math.cos(cast.angle) - (ship.position.z - cast.z) * Math.sin(cast.angle)) || 1;
          steerTo(ship, { x: ship.position.x + Math.cos(cast.angle) * 30 * out, z: ship.position.z - Math.sin(cast.angle) * 30 * out }, { stop: false });
        } else if (far > 34) steerTo(ship, foe.position, { stop: false });
        else {
          pointNose(ship, bearing(ship.position, foe.position) + (setup.classId === 'vanguard_brawler' ? 1.4 * side : 0));
          ship.targetSpeed = setup.classId === 'vanguard_brawler' ? ship.shipClass.maxSpeed * 0.5 : 0;
        }
        continue;
      }
      // Flanker: round to the back along a circle, then stays there with a gun on it
      const ring = setup.classId === 'vanguard_brawler' ? 19 : 22;
      const toBack = Math.PI - Math.abs(angle);
      if (!mob.prey || far > 44) steerTo(ship, foe.position, { stop: false });
      else if (toBack > 0.35 && (helpless || Math.abs(angle) > 1)) {
        const way = Math.abs(angle) > 0.3 ? Math.sign(angle) : -side;
        const next = foe.rotation.y + angle + way * Math.min(0.9, toBack);
        const r = Math.max(ring, Math.min(far, 30));
        steerTo(ship, { x: foe.position.x + Math.sin(next) * r, z: foe.position.z + Math.cos(next) * r }, { stop: false });
      } else if (setup.classId === 'vanguard_brawler') {
        pointNose(ship, bearing(ship.position, foe.position) + 1.5 * (Math.sign(wrap(ship.rotation.y - bearing(ship.position, foe.position))) || 1));
        ship.targetSpeed = ship.shipClass.maxSpeed * 0.25;
      } else {
        pointNose(ship, bearing(ship.position, foe.position));
        ship.targetSpeed = far > 26 ? ship.shipClass.maxSpeed * 0.4 : 0;
      }
    }
    return { ...result, time: 240, left: share(ship), struck };
  };

  const rest = (seconds: number) => {
    zone.player.ship.targetSpeed = 0;
    zone.clearTarget();
    foe.mob!.mode = 'dead';
    foe.mob!.timer = 1e9;
    for (let t = 0; t < seconds; t += STEP) engine.update(STEP);
    engine.effectEvents.length = 0;
  };
  return { fight, rest };
}

const fights = Number(process.argv[2] ?? 40);
const only = (process.argv[3] ?? 'all').toLowerCase();
const level = Number(process.argv[4] ?? 1);
const loaded = process.argv[5] === 'loaded';
const mean = (list: number[]) => list.reduce((s, v) => s + v, 0) / Math.max(1, list.length);
for (const setup of ZONE_SHIPS.filter((s) => only === 'all' || s.title.toLowerCase() === only)) {
  for (const style of ['careless', 'dodger', 'flanker'] as Style[]) {
    Object.assign(knocks, { done: 0, taken: 0 });
    const all = Array.from({ length: fights }, () => open(setup.classId, level, loaded).fight(style));
    const { done, taken } = knocks;
    const rows = Array.from({ length: process.env.QUICK ? 0 : Math.ceil(fights / 4) }, () => {
      const run = open(setup.classId, level, loaded);
      let n = 0;
      for (; n < 8 && run.fight(style).won; n++) run.rest(12);
      return n;
    });
    const times = all.filter((f) => f.won).map((f) => f.time).sort((a, b) => a - b);
    console.log(
      `${zoneShipFor(setup.classId).title.padEnd(9)}${style.padEnd(9)} won ${all.filter((f) => f.won).length}/${fights}  time ${mean(times).toFixed(0)} s` +
      ` (${times[Math.floor(times.length * 0.1)]?.toFixed(0)}-${times[Math.floor(times.length * 0.9)]?.toFixed(0)})  health left ${Math.round(100 * mean(all.map((f) => f.left)))}%` +
      `  behind ${Math.round(100 * mean(all.map((f) => f.behind)))}%  shots taken ${mean(all.map((f) => f.struck)).toFixed(1)} of ${mean(all.map((f) => f.charges)).toFixed(1)}` +
      `  backfires ${mean(all.map((f) => f.backfires)).toFixed(2)}  parts out ${(done / fights).toFixed(1)}, own ${(taken / fights).toFixed(1)}  in a row ${mean(rows).toFixed(1)}`
    );
  }
}
