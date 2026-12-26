/**
 * Ships from the shipyard against common enemies, without graphics: whether every way to build one works, and none beats all others.
 *
 *   npx tsx scripts/yard-sim.ts [fights] [hauler|pack|skiff|jelly|mixed ...] [how many] [Meridian|Wisp|Solace|all]
 *
 * "careless" flies up, turns the side with the most guns to the enemy (a Wisp its nose, for the plasma), stops and shoots. "good" keeps moving, leaves
 * marked ground, goes around behind a hauler, chooses its target and turns its torpedoes to an open side. Torpedoes wait for a side without a shield.
 */
import { pointNose, steerTo } from '../src/game/helm';
import { HuntingZoneController } from '../src/game/zone/HuntingZoneController';
import { inside } from '../src/game/zone/mobAi';
import { Build, DISABLES, fitted, HULLS } from '../src/game/zone/shipyard';
import { zoneShipFor } from '../src/game/zone/zoneData';
import { newProgress } from '../src/game/zone/zoneProgress';
import type { ShipEntity } from '../src/types';
import { countKnocks, knocks, trigger } from './trigger';

(globalThis as any).window ??= {}; // the sound manager looks for an audio context

const STEP = 1 / 30;
const REACT = 0.7;
type Spot = { x: number; z: number };
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const bearing = (a: Spot, b: Spot) => Math.atan2(b.x - a.x, b.z - a.z);
const share = (ship: ShipEntity) => (ship.hull + Object.values(ship.shields).reduce((s, a) => s + a.current, 0)) / (ship.maxHull + Object.values(ship.shields).reduce((s, a) => s + a.max, 0));

/** [name, what is on each hardpoint in the order of the hull] */
const SETS: Record<string, [string, string[]][]> = {
  vanguard_brawler: [ // left, bow, turret, right, stern
    ['first ship', ['battery', 'stall', 'beam', 'battery', 'beam']],
    ['only guns', ['battery', 'lance', 'beam', 'battery', 'pulse']],
    ['only beams', ['beam', 'beam', 'beam', 'beam', 'beam']],
    ['breaker, drain', ['battery', 'drain', 'breaker', 'battery', 'pulse']],
    ['breaker, jam', ['battery', 'jam', 'breaker', 'battery', 'pulse']],
    ['torpedo sides', ['drain', 'battery', 'breaker', 'jam', 'pulse']],
    ['all torpedoes', ['stall', 'drain', 'pulse', 'jam', 'pulse']],
    ['lances', ['lance', 'lance', 'beam', 'lance', 'beam']],
  ],
  vector_dragoon: [ // bow, turret, stern
    ['first ship', ['jam', 'beam', 'pulse']],
    ['only guns', ['battery', 'beam', 'pulse']],
    ['lance', ['lance', 'beam', 'pulse']],
    ['stall', ['stall', 'pulse', 'pulse']],
    ['drain, breaker', ['drain', 'breaker', 'beam']],
  ],
  sanctuary_support: [ // left, bow, right, stern
    ['first ship', ['beam', 'drain', 'beam', 'beam']],
    ['only guns', ['pulse', 'battery', 'pulse', 'beam']],
    ['only beams', ['beam', 'lance', 'beam', 'beam']],
    ['breaker, jam', ['breaker', 'jam', 'breaker', 'pulse']],
    ['pulse, stall', ['pulse', 'stall', 'pulse', 'pulse']],
  ],
};

/** How far off the nose the enemy should be, so that most of the guns reach it. */
function bestAngle(build: Build): number {
  const guns = fitted(build).filter(({ weapon }) => !weapon.disables);
  const worth = (at: number) => guns.reduce((sum, { mount, weapon }) =>
    sum + (mount.turret || Math.abs(wrap(at - mount.facing)) < (weapon.arc * Math.PI) / 360 - 0.12 ? weapon.damage / weapon.cooldown : 0), 0);
  const all = Array.from({ length: 63 }, (_, i) => i * 0.05);
  const most = Math.max(...all.map(worth));
  const good = all.filter((at) => worth(at) > most - 0.1);
  let end = 0;
  while (good[end + 1] - good[end] < 0.06) end++;
  return good[0] === 0 ? 0 : (good[0] + good[end]) / 2; // the middle, because a ship does not hold its nose quite still
}

function fight(build: Build, lineup: string, count: number, good: boolean) {
  const zone = new HuntingZoneController(newProgress(build.classId), { classId: build.classId, build, lineup, count });
  const engine = zone.createEngine();
  const { ship, setup } = zone.player;
  const finger = trigger(good ? 0.35 : 0.6);
  const wisp = build.classId === 'vector_dragoon';
  const offNose = wisp && !good ? 0 : bestAngle(build); // the plasma of the Wisp only flies ahead
  const tubes = ship.weapons.filter((w) => w.disables);
  const deal = engine.applyDamage.bind(engine);
  engine.applyDamage = (...args: Parameters<typeof deal>) => {
    const foe = args[1] as ShipEntity;
    const type = args[3] as string;
    if (type in DISABLES) {
      const hull = foe.hull;
      const down = foe.mob!.parts.down[DISABLES[type]!];
      deal(...args);
      const became = foe.hull >= hull ? 'shield' : foe.isDestroyed ? 'kill' : foe.mob!.parts.down[DISABLES[type]!] > down ? 'part' : 'hull';
      torpedoes[became]++;
    } else deal(...args);
  };
  let begun = 0;
  let known = 0;
  for (let time = 0; time < 240; time += STEP) {
    engine.update(STEP);
    engine.effectEvents.length = 0;
    countKnocks(zone);
    zone.floats.length = 0;
    zone.loot.length = 0;
    const alive = zone.mobs.filter((m) => !m.isDestroyed);
    if (!begun && alive.some((m) => m.mob!.mode === 'fight')) begun = time;
    if (!alive.length || ship.isDestroyed) return { time: time - begun, won: !ship.isDestroyed, left: ship.isDestroyed ? 0 : share(ship) };
    const near = [...alive].sort((a, b) => gap(a.position, ship.position) - gap(b.position, ship.position))[0];
    let foe = zone.mobById(ship.targetId) ?? near;
    if (good) foe = alive.filter((m) => !m.mob!.def.siege && m.mob!.vent > 0.6 && gap(m.position, ship.position) < setup.ranges)[0] ?? alive.find((m) => m.mob!.def.pack?.leads) ?? foe;
    ship.targetId = foe.id;
    const far = gap(foe.position, ship.position);
    const to = bearing(ship.position, foe.position);
    if (far < setup.ranges - 3) finger.press(zone, engine, STEP);
    if (wisp) {
      const plasma = ship.plasmaCharge!;
      if (!plasma.isCharging && zone.skillWait() === 0 && far < setup.ranges) engine.startPlasmaCharge(ship);
      if (plasma.isCharging && plasma.chargeTime > (good ? 1.35 : 0.6) && Math.abs(wrap(to - ship.rotation.y)) < 0.3 && far < 48) engine.releasePlasmaCharge(ship, foe);
    } else if (share(ship) < 0.75 && zone.skillWait() === 0) zone.useSkill(engine);
    if (far > 34) {
      steerTo(ship, foe.position, { stop: false });
      continue;
    }
    const side = Math.sign(wrap(ship.rotation.y - to)) || 1; // keeps the side that it already shows
    if (!good) {
      pointNose(ship, to + side * offNose);
      ship.targetSpeed = 0;
      continue;
    }
    const { cast, vent } = foe.mob!;
    const angle = wrap(bearing(foe.position, ship.position) - foe.rotation.y);
    const danger = alive.map((m) => m.mob!.cast).find((c) => c && inside(c, ship.position, 4));
    known = danger ? known + STEP : 0;
    if (known > REACT && danger!.shape === 'lane') {
      const out = Math.sign((ship.position.x - danger!.x) * Math.cos(danger!.angle) - (ship.position.z - danger!.z) * Math.sin(danger!.angle)) || 1;
      steerTo(ship, { x: ship.position.x + Math.cos(danger!.angle) * 30 * out, z: ship.position.z - Math.sin(danger!.angle) * 30 * out }, { stop: false });
    } else if (known > REACT) {
      const way = bearing(danger!, ship.position);
      steerTo(ship, { x: ship.position.x + Math.sin(way) * 60, z: ship.position.z + Math.cos(way) * 60 }, { stop: false });
    } else if (foe.mob!.def.siege && Math.PI - Math.abs(angle) > 0.5 && (cast || vent > 0 || Math.abs(angle) > 1)) {
      const next = foe.rotation.y + angle + Math.sign(angle || 1) * Math.min(0.9, Math.PI - Math.abs(angle));
      const r = Math.max(20, Math.min(far, 30));
      steerTo(ship, { x: foe.position.x + Math.sin(next) * r, z: foe.position.z + Math.cos(next) * r }, { stop: false });
    } else {
      // A side is open: turns a loaded torpedo to it, the one that takes the shortest turn
      const bare = foe.shields[zone.sideTo(foe)].current <= 0;
      const turn = (facing: number) => Math.abs(wrap(to - facing - ship.rotation.y));
      const tube = bare ? tubes.filter((w) => w.currentCooldown < 2).sort((a, b) => turn(a.localFacingAngle!) - turn(b.localFacingAngle!))[0] : undefined;
      pointNose(ship, tube ? to - tube.localFacingAngle! : to + side * offNose);
      ship.targetSpeed = ship.shipClass.maxSpeed * (wisp ? 0.35 : 0.5);
    }
  }
  return { time: 240, won: false, left: share(ship) };
}

/** What became of the torpedoes that hit something. */
const torpedoes = { shield: 0, hull: 0, part: 0, kill: 0 };
const fights = Number(process.argv[2] ?? 20);
const lineup = process.argv[3] ?? 'hauler';
const count = Number(process.argv[4] ?? (lineup === 'pack' ? 3 : 1));
const only = (process.argv[5] ?? 'all').toLowerCase();
const mean = (list: number[]) => list.reduce((s, v) => s + v, 0) / Math.max(1, list.length);
for (const hull of HULLS) {
  const { title } = zoneShipFor(hull.classId);
  if (only !== 'all' && only !== title.toLowerCase()) continue;
  for (const [name, weapons] of SETS[hull.classId]) {
    const build: Build = { id: name, name, classId: hull.classId, mounts: Object.fromEntries(hull.mounts.map((m, i) => [m.id, weapons[i]])) };
    const cells = [false, true].map((good) => {
      Object.assign(knocks, { done: 0, taken: 0 });
      Object.assign(torpedoes, { shield: 0, hull: 0, part: 0, kill: 0 });
      const all = Array.from({ length: fights }, () => fight(build, lineup, count, good));
      const won = all.filter((f) => f.won);
      return `${good ? 'good' : 'careless'} ${String(won.length).padStart(2)}/${fights} ${mean(won.map((f) => f.time)).toFixed(0).padStart(3)} s, health ${String(Math.round(100 * mean(all.map((f) => f.left)))).padStart(3)}%, parts out ${(knocks.done / fights).toFixed(1)}` + (build.mounts && Object.values(torpedoes).some((n) => n) ? `, torpedoes ${Object.entries(torpedoes).map(([what, n]) => `${what} ${(n / fights).toFixed(1)}`).join(' ')}` : '');
    });
    console.log(`${title.padEnd(9)}${name.padEnd(16)}${cells.join('   ')}`);
  }
}
