/**
 * How the common mobs fly and fight, on every map that has them: Haven Reach, the combat test and the camps of the war.
 * The map says who is there, who gets hurt and what is shown, see `MobWorld`. Packs, Bells and Menders have files of their own.
 */
import { soundManager } from '../../audio/soundManager';
import type { Asteroid, ShipEntity } from '../../types';
import { around } from '../helm';
import type { SpaceCombatEngine } from '../spaceCombatEngine';
import { flyBell } from './bells';
import type { FloatKind } from './HuntingZoneController';
import { flyMender } from './menders';
import type { Pack } from './packs';
import { isDown } from './parts';
import { type Camp, ZONE_TUNING as T } from './zoneData';
import type { MobCast, MobState } from './zoneShips';

type Spot = { x: number; z: number };

/** Somebody that mobs can be after. */
export interface Prey {
  ship: ShipEntity;
  /** Nothing attacks it where it is. */
  safe: boolean;
}

/** What a map with mobs has to offer them. */
export interface MobWorld {
  readonly time: number;
  readonly mobs: readonly ShipEntity[];
  readonly pilots: readonly Prey[];
  /** Whoever looks at the screen and hears the sounds. */
  readonly player: Prey;
  readonly rocks: Asteroid[];
  /** How far to turn aside where walls or moons are in the way. Open space needs none. */
  aside?(from: Spot, heading: number, far: number): number;
  pilotById(id: string | null | undefined): Prey | undefined;
  packOf(camp: Camp): Pack;
  mobsIn(at: Spot, radius: number): ShipEntity[];
  /** The mob turns on whoever hurt it, and its camp may join in. */
  provoke(ship: ShipEntity, by: Prey, amount: number): void;
  /** Damage that a mob takes from one of its own kind. It counts for the one who made that happen. */
  scorch(engine: SpaceCombatEngine, ship: ShipEntity, by: Prey, amount: number): void;
  /** The big hits: runs, shots and bursts that were announced. */
  smash(engine: SpaceCombatEngine, from: ShipEntity, prey: Prey, damage: number): void;
  shoot(engine: SpaceCombatEngine, from: ShipEntity, to: ShipEntity, damage: number, color: string, pulses: number): void;
  say(at: { x: number; y?: number; z: number }, text: string, kind: FloatKind, color?: string): void;
}

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const roll = (low: number, high: number) => low + Math.random() * (high - low);

/** What each kind does in a fight. */
export function fight(world: MobWorld, dt: number, engine: SpaceCombatEngine, ship: ShipEntity, prey: Prey, power: number) {
  const mob = ship.mob!;
  const { def } = mob;
  if (def.siege) return siege(world, dt, engine, ship, mob, prey, power);
  if (def.pack) return world.packOf(mob.camp).fly(dt, engine, ship, prey, power);
  if (def.swell) return flyBell(world, dt, engine, ship, prey, power);
  if (def.mend) return flyMender(world, dt, engine, ship, prey, power);

  // Heavy ships turn slowly: nothing stays behind one for long, where no gun reaches it
  const { position, rotation } = prey.ship;
  const distance = gap(position, ship.position);
  const behind = Math.abs(wrap(Math.atan2(ship.position.x - position.x, ship.position.z - position.z) - rotation.y)) > 2.1;
  mob.behind = behind ? mob.behind + dt : Math.max(0, mob.behind - dt);
  if (mob.behind > 2.5) {
    mob.side = -mob.side as 1 | -1;
    mob.behind = -5;
  }
  circle(world, ship, mob, position, distance);
  keepApart(world, dt, ship, mob);
  mob.attackIn -= dt;
  if (def.attack && mob.attackIn <= 0 && distance <= def.attack.range) {
    mob.attackIn = def.attack.cooldown * roll(0.85, 1.2);
    world.shoot(engine, ship, prey.ship, def.attack.damage * power, def.attack.color, def.attack.pulse ?? 1);
  }
}

/**
 * A siege ship takes turns: it brings its bow round to its prey, holds still to charge a shot along it, then cools down.
 * It can only turn in the first of the three, and that is what makes it easy to beat for those who fly around it.
 */
function siege(world: MobWorld, dt: number, engine: SpaceCombatEngine, ship: ShipEntity, mob: MobState, prey: Prey, power: number) {
  const { def } = mob;
  const { aim, vent, gun, patience } = def.siege!;
  const { position } = prey.ship;
  const distance = gap(position, ship.position);
  const off = wrap(Math.atan2(position.x - ship.position.x, position.z - ship.position.z) - ship.rotation.y);
  const limit = (def.turn * Math.PI) / 180;
  mob.attackIn -= dt;

  if (mob.cast) {
    ship.targetSpeed = 0;
    ship.targetAngularVelocity = clamp(wrap(mob.cast.angle - ship.rotation.y) * 3, -limit * 2, limit * 2);
    mob.cast.left -= dt;
    if (mob.cast.left > 0) return;
    const second = mob.loaded && !mob.cast.again;
    strike(world, engine, ship, power);
    if (gap(world.player.ship.position, ship.position) < 120) {
      soundManager.outOfEarshot = false;
      soundManager.playSunlance();
    }
    if (second) beginCharge(ship, mob, clamp(off, -T.loaded.swing, T.loaded.swing), T.loaded.again, true);
    else Object.assign(mob, { vent, castIn: vent + def.cast!.cooldown * roll(0.85, 1.15) });
    return;
  }

  if (def.attack && mob.attackIn <= 0 && distance <= def.attack.range && Math.abs(off) < gun) {
    mob.attackIn = def.attack.cooldown * roll(0.85, 1.2);
    world.shoot(engine, ship, prey.ship, def.attack.damage * power, def.attack.color, def.attack.pulse ?? 1);
  }
  mob.castIn -= dt;
  if (mob.vent > 0) {
    mob.vent -= dt;
    ship.targetSpeed = 0;
    ship.targetAngularVelocity = 0;
    return;
  }
  // Somebody who stays behind it makes it lose its patience, and it charges at nothing
  const lined = Math.abs(off) < (isDown(ship, 'engines') ? 0.08 : aim);
  if (!isDown(ship, 'weapons') && distance <= def.cast!.within && mob.castIn <= (lined ? 0 : -patience)) {
    beginCharge(ship, mob, lined ? off : 0, def.cast!.time);
    if (prey === world.player) soundManager.playCastWarning(lined);
    return;
  }
  steer(world, ship, position, distance > def.distance ? def.speed : 0);
}

/** Begins to charge along its bow, turned by `off`. */
function beginCharge(ship: ShipEntity, mob: MobState, off: number, time: number, again = false) {
  const { name, shape, length, width, color } = mob.def.cast!;
  mob.cast = { name, shape, x: ship.position.x, z: ship.position.z, angle: ship.rotation.y + off, length, width, color, left: time, total: time, hurt: 0, again };
}

/** A siege ship lost too much hull while it charged: the shot goes off inside it. */
export function backfire(world: MobWorld, engine: SpaceCombatEngine, ship: ShipEntity, by: Prey) {
  const mob = ship.mob!;
  const { backfire: share, vent } = mob.def.siege!;
  const { angle, color } = mob.cast!;
  const damage = ship.maxHull * share;
  mob.cast = null;
  mob.vent = vent;
  mob.castIn = mob.def.cast!.cooldown;
  ship.hull -= damage;
  engine.emitEffect({ kind: 'bloom', position: { x: ship.position.x + Math.sin(angle) * 3, y: 1.4, z: ship.position.z + Math.cos(angle) * 3 }, color, size: 5 });
  if (by !== world.player) return;
  soundManager.playInterrupted();
  world.say({ ...ship.position, y: 3 }, `Backfire! ${Math.round(damage)}`, 'crit', '#ffb347');
}

/** Whether a spot is on marked ground, or within `more` metres of it. */
export function inside(cast: MobCast, at: Spot, more = 0, ends = more): boolean {
  const dx = at.x - cast.x;
  const dz = at.z - cast.z;
  if (cast.shape === 'circle') return Math.hypot(dx, dz) < cast.length + ends;
  const ahead = dx * Math.sin(cast.angle) + dz * Math.cos(cast.angle);
  const aside = Math.abs(dx * Math.cos(cast.angle) - dz * Math.sin(cast.angle));
  return ahead > -ends && ahead < cast.length + ends && aside < cast.width / 2 + more;
}

/** An announced attack goes off: whoever is still on the marked ground is hit. Without `power` it only looks like it. */
export function strike(world: MobWorld, engine: SpaceCombatEngine, ship: ShipEntity, power: number | null): boolean {
  const mob = ship.mob!;
  const cast = mob.cast!;
  mob.cast = null;
  engine.emitEffect({
    kind: 'strike', shape: cast.shape, position: { x: cast.x, y: 0, z: cast.z }, angle: cast.angle, length: cast.length, width: cast.width, color: cast.color,
  });
  if (power === null) return false;
  let hit = false;
  const damage = (cast.damage ?? mob.def.cast!.damage) * power;
  world.pilots.forEach((p) => {
    if (p.ship.isDestroyed || p.safe) return;
    if (inside(cast, p.ship.position, 1.5, cast.shape === 'circle' ? 1 : 0)) {
      hit = true;
      world.smash(engine, ship, p, damage);
    } else if (p === world.player && gap(p.ship.position, cast) < cast.length + 14) {
      world.say(p.ship.position, 'Dodged', 'note', '#8fe9ff');
    }
  });
  return hit;
}

// ---------------------------------------------------------------- Flying

/** Drifts from spot to spot around its place in the camp. */
export function graze(world: MobWorld, ship: ShipEntity, mob: MobState) {
  ship.shipClass.maxSpeed = mob.def.speed;
  if (gap(ship.position, mob.goal) < 5 || mob.timer < -14) {
    if (mob.timer > 0) {
      ship.targetSpeed = mob.def.creature ? 1.2 : 0;
      ship.targetAngularVelocity = 0;
      return;
    }
    const turn = Math.random() * Math.PI * 2;
    const r = mob.camp.spread * Math.sqrt(Math.random());
    mob.goal = { x: mob.camp.x + Math.cos(turn) * r, z: mob.camp.z + Math.sin(turn) * r };
    mob.timer = roll(3, 8);
  }
  steer(world, ship, mob.goal, mob.def.speed * 0.24);
}

/** Keeps its distance from the prey while moving around it. */
export function circle(world: MobWorld, ship: ShipEntity, mob: MobState, prey: Spot, distance: number) {
  const { def } = mob;
  if (distance > def.distance * 1.35) return steer(world, ship, prey, def.speed);
  const toPrey = Math.atan2(prey.x - ship.position.x, prey.z - ship.position.z);
  // 90 degrees off is a circle, more than that moves away
  const off = clamp(1.57 + (1 - distance / def.distance) * 1.6, 0.9, 2.5) * mob.side;
  const heading = toPrey + off;
  steer(world, ship, { x: ship.position.x + Math.sin(heading) * 20, z: ship.position.z + Math.cos(heading) * 20 }, def.speed * 0.62);
}

export function steer(world: Pick<MobWorld, 'rocks' | 'aside'>, ship: ShipEntity, to: Spot, speed: number) {
  ship.waypoint = null;
  let heading = Math.atan2(to.x - ship.position.x, to.z - ship.position.z);
  if (speed > 0) heading += around(ship, world.rocks, heading, gap(to, ship.position)) || (world.aside?.(ship.position, heading, gap(to, ship.position)) ?? 0);
  const off = wrap(heading - ship.rotation.y);
  const limit = (ship.shipClass.turnRate * Math.PI) / 180;
  ship.targetAngularVelocity = clamp(off * 3, -limit, limit);
  // Slow enough to come round to a spot nearby instead of circling it
  const tight = Math.abs(off) > 0.35 ? Math.max(3, limit * gap(to, ship.position) * 0.5) : speed;
  ship.targetSpeed = Math.min(tight, speed * (Math.abs(off) > 1.3 ? 0.55 : 1));
}

export function keepApart(world: MobWorld, dt: number, ship: ShipEntity, mob: MobState) {
  world.mobs.forEach((other) => {
    if (other === ship || other.isDestroyed || other.mob!.prey !== mob.prey) return;
    const dx = ship.position.x - other.position.x;
    const dz = ship.position.z - other.position.z;
    const distance = Math.hypot(dx, dz) || 0.1;
    if (distance > 13) return;
    const push = ((13 - distance) * dt * 0.9) / distance;
    ship.position.x += dx * push;
    ship.position.z += dz * push;
  });
}
