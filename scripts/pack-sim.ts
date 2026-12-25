/**
 * One ship against a Pack Leader and its skiffs, without graphics.
 *
 *   npx tsx scripts/pack-sim.ts [fights] [Meridian|Wisp|Solace|all] [level] [skiffs] [first]
 *
 * "careless" stops and shoots whatever is nearest. "mover" keeps flying in a circle and shoots the same. "smart" flies
 * out of marked lanes, or turns a full side to them, and shoots whoever has burnt-out engines. `first` is who the
 * smart pilot shoots when nobody has: "leader" (usual) or "skiff". Each fight starts whole. "In a row"
 * is how many fights, with 15 seconds in between, a pilot gets through before the ship is lost (at most 6).
 */
import { pointNose, steerTo } from '../src/game/helm';
import { HuntingZoneController } from '../src/game/zone/HuntingZoneController';
import { ZONE_SHIPS } from '../src/game/zone/zoneData';
import { newProgress } from '../src/game/zone/zoneProgress';
import { setMobLevel } from '../src/game/zone/zoneShips';
import type { ShipEntity } from '../src/types';

(globalThis as any).window ??= {}; // the sound manager looks for an audio context

const STEP = 1 / 30;
const REACT = 0.7;
type Style = 'careless' | 'mover' | 'smart';
type Spot = { x: number; z: number };
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const bearing = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const share = (ship: ShipEntity) => (ship.hull + Object.values(ship.shields).reduce((s, a) => s + a.current, 0)) / (ship.maxHull + 4 * ship.shields.front.max);

interface Fight { time: number; won: boolean; left: number; hits: number; runs: number; leaderAt: number }
/** Of all double runs: how many degrees lie between the two, seen from the prey. */
const apart: number[] = [];

function open(classId: string, level: number, skiffs: number, first: string) {
  const zone = new HuntingZoneController({ ...newProgress(classId), level });
  (zone as any).gainXp = () => {}; // a new level repairs the ship, which would hide the damage
  const engine = zone.createEngine();
  const size = skiffs + 1;
  const camp = zone.mobs.find((m) => m.mob!.kind === 'leader' && m.mob!.camp.mobs.length >= size)!.mob!.camp;
  const pack = zone.mobs.filter((m) => m.mob!.camp === camp && m.mob!.def.pack).slice(0, size);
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

  const fight = (style: Style): Fight => {
    pack.forEach((foe) => {
      setMobLevel(foe);
      foe.isDestroyed = false;
      foe.position = { ...foe.mob!.home, y: 0 };
      foe.mob!.threat.clear();
      Object.assign(foe.mob!, { mode: 'idle', prey: null, cast: null, run: null, vent: 0, stagger: 0, age: 99 });
    });
    const from = Math.random() * Math.PI * 2;
    ship.position = { x: camp.x + Math.sin(from) * 85, y: 0, z: camp.z + Math.cos(from) * 85 };
    ship.rotation.y = from + Math.PI;
    me.lastHit = -99;
    hits = 0;
    let begun = 0;
    let seen = 0;
    let runs = 0;
    let leaderAt = 0;
    const running = new Set<string>();
    for (let time = 0; time < 240; time += STEP) {
      engine.update(STEP);
      engine.effectEvents.length = 0;
      zone.floats.length = 0;
      zone.loot.length = 0;
      const alive = pack.filter((m) => !m.isDestroyed);
      if (!leaderAt && pack[0].isDestroyed) leaderAt = time - begun;
      if (!alive.length || ship.isDestroyed) return { time: time - begun, won: !ship.isDestroyed, left: ship.isDestroyed ? 0 : share(ship), hits, runs, leaderAt };
      if (!begun && alive.some((m) => m.mob!.mode === 'fight')) begun = time;
      const pair = alive.filter((m) => m.mob!.cast && m.mob!.cast.left > m.mob!.cast.total - STEP * 1.5);
      if (pair.length === 2) apart.push(Math.abs(wrap(bearing(ship.position, pair[0].position) - bearing(ship.position, pair[1].position))) * 180 / Math.PI);
      pack.forEach((m) => {
        if (m.mob!.run && !running.has(m.id)) runs++;
        if (m.mob!.run) running.add(m.id);
        else running.delete(m.id);
      });
      const near = [...alive].sort((a, b) => gap(a.position, ship.position) - gap(b.position, ship.position))[0];
      if (!alive.some((m) => m.mob!.mode === 'fight')) {
        steerTo(ship, near.position, { stop: false });
        if (gap(near.position, ship.position) < setup.ranges - 6) {
          ship.targetId = near.id;
          zone.attack(engine);
        }
        continue;
      }
      // Whom to shoot
      let target = zone.mobById(ship.targetId) ?? near;
      if (style === 'smart') {
        const spent = alive.filter((m) => m.mob!.vent > 0.6 && gap(m.position, ship.position) < setup.ranges).sort((a, b) => a.hull - b.hull)[0];
        const leader = alive.find((m) => m.mob!.def.pack!.leads);
        const usual = first === 'leader' ? leader ?? near : alive.find((m) => m !== leader) ?? near;
        target = spent ?? usual;
      }
      if (ship.targetId !== target.id || !me.attacking) {
        ship.targetId = target.id;
        zone.attack(engine);
      }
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
      const lanes = zone.incoming();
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
    return { time: 240, won: false, left: share(ship), hits, runs, leaderAt };
  };
  const rest = (seconds: number) => {
    ship.targetSpeed = 0;
    ship.targetAngularVelocity = 0;
    zone.stopAttack();
    pack.forEach((m) => Object.assign(m.mob!, { mode: 'dead', timer: 1e9 }));
    for (let t = 0; t < seconds; t += STEP) engine.update(STEP);
    engine.effectEvents.length = 0;
  };
  return { fight, rest };
}

const fights = Number(process.argv[2] ?? 24);
const only = (process.argv[3] ?? 'all').toLowerCase();
const level = Number(process.argv[4] ?? 1);
const skiffs = Number(process.argv[5] ?? 2);
const first = process.argv[6] ?? 'leader';
const mean = (list: number[]) => list.reduce((s, v) => s + v, 0) / Math.max(1, list.length);
for (const setup of ZONE_SHIPS.filter((s) => only === 'all' || s.title.toLowerCase() === only)) {
  for (const style of ['careless', 'mover', 'smart'] as Style[]) {
    const all = Array.from({ length: fights }, () => open(setup.classId, level, skiffs, first).fight(style));
    const rows = Array.from({ length: Math.ceil(fights / 4) }, () => {
      const run = open(setup.classId, level, skiffs, first);
      let n = 0;
      for (; n < 6 && run.fight(style).won; n++) run.rest(15);
      return n;
    });
    const pincers = apart.splice(0);
    const times = all.filter((f) => f.won).map((f) => f.time).sort((a, b) => a - b);
    console.log(
      `${setup.title.padEnd(9)}${style.padEnd(9)} won ${all.filter((f) => f.won).length}/${fights}  time ${mean(times).toFixed(0)} s` +
      ` (${times[Math.floor(times.length * 0.1)]?.toFixed(0)}-${times[Math.floor(times.length * 0.9)]?.toFixed(0)})  health left ${Math.round(100 * mean(all.map((f) => f.left)))}%` +
      `  runs that hit ${mean(all.map((f) => f.hits)).toFixed(1)} of ${mean(all.map((f) => f.runs)).toFixed(1)}  leader gone after ${mean(all.map((f) => f.leaderAt)).toFixed(0)} s  in a row ${mean(rows).toFixed(1)}` +
      `  double runs ${pincers.length}, from opposite sides ${Math.round(100 * mean(pincers.map((d) => +(d > 110))))}%`
    );
  }
}
