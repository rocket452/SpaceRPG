/**
 * One ship against a group, without graphics.
 *
 *   npx tsx scripts/group-sim.ts pack|bells|mender [fights] [Meridian|Wisp|Solace|all] [level] [others]
 *   PART=weapons npx tsx ...     what the torpedo knocks out: engines, weapons, shields, or none for a gun in its place
 *   ENGINE=gyro SHIELD=prow COIL=breach WEAVE=plated npx tsx ...     what is in the slots
 *
 * pack: a Pack Leader and `others` skiffs. bells: `others` Ember Bells and one more. mender: a Mender Drone and
 * `others` skiffs, 9 puts a Pack Leader with one skiff in front of it.
 *
 * "careless" stops and shoots whatever is nearest. "mover" keeps flying in a circle and shoots the same. "smart" gives
 * the answer to the habit: out of marked lanes, away from the Bells, through the repair line. It shoots whoever is
 * open. Each fight starts whole. "Hit" counts announced attacks that hit the pilot, "paid off" how often the answer
 * worked: runs that missed, Bells caught in a burst, lines cut. "In a row" is how many fights, with 15 seconds in
 * between, a pilot gets through before the ship is lost (at most 6).
 */
import { pointNose, steerTo } from '../src/game/helm';
import { HuntingZoneController } from '../src/game/zone/HuntingZoneController';
import { MobKind, ZONE_SHIPS } from '../src/game/zone/zoneData';
import { newProgress } from '../src/game/zone/zoneProgress';
import { buildMob, setMobLevel } from '../src/game/zone/zoneShips';
import type { ShipEntity } from '../src/types';
import { choosePart, chooseSlots, countKnocks, knocks, trigger, useSlots } from './trigger';

(globalThis as any).window ??= {}; // the sound manager looks for an audio context

const STEP = 1 / 30;
const REACT = 0.7;
type Style = 'careless' | 'mover' | 'smart';
type Spot = { x: number; z: number };
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
type Kind = 'pack' | 'bells' | 'mender';
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const bearing = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const share = (ship: ShipEntity) => (ship.hull + Object.values(ship.shields).reduce((s, a) => s + a.current, 0)) / (ship.maxHull + Object.values(ship.shields).reduce((s, a) => s + a.max, 0));

interface Fight { time: number; won: boolean; left: number; hits: number; attacks: number; paid: number }
/** Of all double runs: how many degrees lie between the two, seen from the prey. */
const apart: number[] = [];

function open(kind: Kind, classId: string, level: number, others: number) {
  const zone = new HuntingZoneController({ ...newProgress(classId), level });
  (zone as any).gainXp = () => {}; // a new level repairs the ship, which would hide the damage
  const engine = zone.createEngine();
  choosePart(zone);
  chooseSlots(zone);
  const wanted: MobKind[] = kind === 'bells' ? Array(others + 1).fill('jelly')
    : kind === 'pack' ? ['leader', ...Array(others).fill('skiff')]
    : others === 9 ? ['leader', 'skiff', 'mender'] : [...Array(others).fill('skiff'), 'mender'];
  const { camp } = zone.mobs.find((m) => m.mob!.kind === (kind === 'bells' ? 'jelly' : kind === 'pack' || others === 9 ? 'leader' : 'mender'))!.mob!;
  const pack = wanted.map((k, i) => {
    const turn = (i / wanted.length) * Math.PI * 2;
    return buildMob(`mob_9${i}`, k, camp, { x: camp.x + Math.sin(turn) * 9, z: camp.z + Math.cos(turn) * 9 });
  });
  camp.levels = [level, level]; // the rules keep one pack for each camp, so it has to stay the same object
  camp.respawn = 1e9;
  zone.mobs.splice(0, zone.mobs.length, ...pack);
  zone.pilots.splice(1);
  engine.enemies = pack;
  const me = zone.player;
  const { ship, setup } = me;
  const heavy = setup.classId === 'vanguard_brawler';
  const wisp = setup.classId === 'vector_dragoon';
  let hits = 0;
  const deal = engine.applyDamage.bind(engine);
  engine.applyDamage = (...args: Parameters<typeof deal>) => {
    if (args[3] === 'mob_blast') hits++;
    deal(...args);
  };

  const finger = { careless: trigger(0.6), mover: trigger(0.6), smart: trigger(0.35) };

  const fight = (style: Style): Fight => {
    finger[style].reset();
    pack.forEach((foe) => {
      setMobLevel(foe);
      foe.isDestroyed = false;
      foe.position = { ...foe.mob!.home, y: 0 };
      foe.mob!.threat.clear();
      Object.assign(foe.mob!, { mode: 'idle', prey: null, cast: null, run: null, link: null, vent: 0, age: 99 });
    });
    const from = Math.random() * Math.PI * 2;
    ship.position = { x: camp.x + Math.sin(from) * 85, y: 0, z: camp.z + Math.cos(from) * 85 };
    ship.rotation.y = from + Math.PI;
    me.lastHit = -99;
    hits = 0;
    let begun = 0;
    let seen = 0;
    let attacks = 0;
    let paid = 0;
    const busy = new Set<string>();
    for (let time = 0; time < 240; time += STEP) {
      engine.update(STEP);
      engine.effectEvents.length = 0;
      zone.floats.forEach((f) => {
        if (/caught in the burst|Line cut/i.test(f.text) || (kind === 'pack' && f.text === 'Missed')) paid += /^\d/.test(f.text) ? Number(f.text[0]) : 1;
      });
      countKnocks(zone);
      zone.floats.length = 0;
      zone.loot.length = 0;
      const alive = pack.filter((m) => !m.isDestroyed);
      if (!alive.length || ship.isDestroyed) return { time: time - begun, won: !ship.isDestroyed, left: ship.isDestroyed ? 0 : share(ship), hits, attacks, paid };
      if (!begun && alive.some((m) => m.mob!.mode === 'fight')) begun = time;
      if (style !== 'careless') useSlots(zone, engine);
      const pair = alive.filter((m) => m.mob!.def.pack && m.mob!.cast && m.mob!.cast.left > m.mob!.cast.total - STEP * 1.5);
      if (pair.length === 2) apart.push(Math.abs(wrap(bearing(ship.position, pair[0].position) - bearing(ship.position, pair[1].position))) * 180 / Math.PI);
      pack.forEach((m) => {
        const now = kind === 'mender' ? m.mob!.link : m.mob!.cast;
        if (now && !busy.has(m.id)) attacks++;
        if (now) busy.add(m.id);
        else busy.delete(m.id);
      });
      const near = [...alive].sort((a, b) => gap(a.position, ship.position) - gap(b.position, ship.position))[0];
      if (!alive.some((m) => m.mob!.mode === 'fight')) {
        steerTo(ship, near.position, { stop: false });
        if (gap(near.position, ship.position) < setup.ranges - 6) {
          ship.targetId = near.id;
          finger[style].press(zone, engine, STEP);
        }
        continue;
      }
      // Whom to shoot
      let target = zone.mobById(ship.targetId) ?? near;
      if (style === 'smart') {
        const spent = alive.filter((m) => m.mob!.vent > 0.6 && gap(m.position, ship.position) < setup.ranges).sort((a, b) => a.hull - b.hull)[0];
        target = spent ?? alive.find((m) => m.mob!.def.pack?.leads) ?? near;
      }
      ship.targetId = target.id;
      // A good pilot saves the shot if somebody is about to be open
      const soon = alive.some((m) => m.mob!.run || (m.mob!.cast && m.mob!.cast.left < 1.2));
      finger[style].press(zone, engine, STEP, style === 'smart' && soon ? (gun) => !gun.open : undefined);
      const far = gap(target.position, ship.position);
      const to = bearing(ship.position, target.position);
      if (wisp) {
        const plasma = ship.plasmaCharge!;
        if (!plasma.isCharging && zone.skillWait() === 0) engine.startPlasmaCharge(ship);
        const ready = style === 'careless' ? 0.6 : 1.35;
        // A good pilot keeps the shot for burnt-out engines, but not for ever
        const worth = style !== 'smart' || target.mob!.vent > 0 || plasma.chargeTime > 1.35 && !alive.some((m) => m.mob!.cast || m.mob!.run);
        if (plasma.isCharging && plasma.chargeTime > ready && worth && Math.abs(wrap(to - ship.rotation.y)) < 0.3 && far < 48) engine.releasePlasmaCharge(ship, target);
      } else if (style !== 'careless' && share(ship) < 0.75 && zone.skillWait() === 0) zone.useSkill(engine);
      if (heavy && style !== 'careless' && alive.filter((m) => gap(m.position, ship.position) < 24).length >= 2) zone.useSpecial(engine);

      if (far > setup.ranges - 4 && !alive.some((m) => m.mob!.cast || m.mob!.link)) {
        steerTo(ship, target.position, { stop: false });
        continue;
      }
      if (style === 'careless') {
        pointNose(ship, to);
        ship.targetSpeed = 0;
        continue;
      }
      if (style === 'mover') {
        ship.targetSpeed = ship.shipClass.maxSpeed * 0.5;
        ship.targetAngularVelocity = 0.2;
        continue;
      }
      const bell = alive.find((m) => m.mob!.def.swell && m.mob!.cast);
      const link = alive.find((m) => m.mob!.link);
      if (bell) {
        // Away from the middle of them, so that they all end up behind
        const middle = alive.reduce((m, f) => ({ x: m.x + f.position.x / alive.length, z: m.z + f.position.z / alive.length }), { x: 0, z: 0 });
        const { left, total, length } = bell.mob!.cast!;
        if (total - left > REACT && (gap(bell.position, ship.position) < length + 8 || left > 2)) {
          const way = bearing(gap(middle, ship.position) > 6 ? middle : bell.position, ship.position);
          steerTo(ship, { x: ship.position.x + Math.sin(way) * 60, z: ship.position.z + Math.cos(way) * 60 }, { stop: false });
          ship.targetSpeed = ship.shipClass.maxSpeed; // turning is slow, so it keeps its speed up
          continue;
        }
      }
      if (link && !zone.incoming().length) {
        const { to: friend } = link.mob!.link!;
        const long = gap(link.position, friend.position) || 1;
        const along = { x: (friend.position.x - link.position.x) / long, z: (friend.position.z - link.position.z) / long };
        const at = Math.min(long * 0.85, Math.max(long * 0.15, (ship.position.x - link.position.x) * along.x + (ship.position.z - link.position.z) * along.z));
        steerTo(ship, { x: link.position.x + along.x * at, z: link.position.z + along.z * at }, { stop: false });
        continue;
      }
      const lanes = kind === 'bells' ? [] : zone.incoming();
      seen = lanes.length ? seen + STEP : 0;
      if (seen > REACT) {
        // Straight across the first lane, whichever way is closer to where the ship is going
        const cast = alive.map((m) => m.mob!.cast).find((c) => c)!;
        const [a, b] = [cast.angle + Math.PI / 2, cast.angle - Math.PI / 2];
        steerTo(ship, { x: ship.position.x + Math.sin(Math.abs(wrap(a - ship.rotation.y)) < Math.abs(wrap(b - ship.rotation.y)) ? a : b) * 40, z: ship.position.z + Math.cos(Math.abs(wrap(a - ship.rotation.y)) < Math.abs(wrap(b - ship.rotation.y)) ? a : b) * 40 }, { stop: false });
      } else if (heavy) {
        const side = Math.sign(wrap(ship.rotation.y - to)) || 1;
        pointNose(ship, to + side * 1.45);
        ship.targetSpeed = ship.shipClass.maxSpeed * 0.7;
      } else if (wisp) {
        pointNose(ship, to);
        ship.targetSpeed = ship.shipClass.maxSpeed * (far > 22 ? 0.4 : 0.1);
      } else {
        pointNose(ship, to + 0.9);
        ship.targetSpeed = ship.shipClass.maxSpeed * 0.5;
      }
    }
    return { time: 240, won: false, left: share(ship), hits, attacks, paid };
  };
  const rest = (seconds: number) => {
    ship.targetSpeed = 0;
    ship.targetAngularVelocity = 0;
    zone.clearTarget();
    pack.forEach((m) => Object.assign(m.mob!, { mode: 'dead', timer: 1e9 }));
    for (let t = 0; t < seconds; t += STEP) engine.update(STEP);
    engine.effectEvents.length = 0;
  };
  return { fight, rest };
}

const kind = (process.argv[2] ?? 'pack') as Kind;
const fights = Number(process.argv[3] ?? 24);
const only = (process.argv[4] ?? 'all').toLowerCase();
const level = Number(process.argv[5] ?? 1);
const others = Number(process.argv[6] ?? (kind === 'pack' ? 2 : 1));
const mean = (list: number[]) => list.reduce((s, v) => s + v, 0) / Math.max(1, list.length);
for (const setup of ZONE_SHIPS.filter((s) => only === 'all' || s.title.toLowerCase() === only)) {
  for (const style of ['careless', 'mover', 'smart'] as Style[]) {
    Object.assign(knocks, { done: 0, taken: 0 });
    const all = Array.from({ length: fights }, () => open(kind, setup.classId, level, others).fight(style));
    const { done, taken } = knocks;
    const rows = Array.from({ length: process.env.QUICK ? 0 : Math.ceil(fights / 4) }, () => {
      const run = open(kind, setup.classId, level, others);
      let n = 0;
      for (; n < 6 && run.fight(style).won; n++) run.rest(15);
      return n;
    });
    const pincers = apart.splice(0);
    const times = all.filter((f) => f.won).map((f) => f.time).sort((a, b) => a - b);
    console.log(
      `${setup.title.padEnd(9)}${style.padEnd(9)} won ${all.filter((f) => f.won).length}/${fights}  time ${mean(times).toFixed(0)} s` +
      ` (${times[Math.floor(times.length * 0.1)]?.toFixed(0)}-${times[Math.floor(times.length * 0.9)]?.toFixed(0)})  health left ${Math.round(100 * mean(all.map((f) => f.left)))}%` +
      `  hit ${mean(all.map((f) => f.hits)).toFixed(1)}  ${kind === 'mender' ? 'lines' : 'attacks'} ${mean(all.map((f) => f.attacks)).toFixed(1)}  paid off ${mean(all.map((f) => f.paid)).toFixed(1)}  parts out ${(done / fights).toFixed(1)}, own ${(taken / fights).toFixed(1)}  in a row ${mean(rows).toFixed(1)}` + (!pincers.length ? '' :
      `  double runs ${pincers.length}, from opposite sides ${Math.round(100 * mean(pincers.map((d) => +(d > 110))))}%`)
    );
  }
}
