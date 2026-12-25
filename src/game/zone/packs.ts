/**
 * How a pack of skiffs fights. It circles its prey, and every few seconds some of it make an attack run: a lane is
 * marked on the ground, then the skiff shoots down it. A run burns out its engines and takes its shields with them, for
 * longer if it missed, so the moment after a run is the moment to shoot. A Pack Leader sends two at once from opposite sides, the first of
 * them at the weakest shield, and when it dies the whole pack falls apart for a while.
 */
import { soundManager } from '../../audio/soundManager';
import type { ShieldArcKey, ShipEntity } from '../../types';
import { ShipFlightController } from '../ShipFlightController';
import { SIDES } from '../shieldRecharge';
import type { SpaceCombatEngine } from '../spaceCombatEngine';
import type { HuntingZoneController, Pilot } from './HuntingZoneController';

export const PACK_TUNING = {
  /** Metres between the prey and the circling pack. The leader stays further out. */
  ring: 31,
  leaderRing: 39,
  /** How fast the circle turns, in radians per second. */
  drift: 0.1,
  /** Seconds from the end of the last run to the next: with a leader and without. */
  rest: { led: 3, loose: 3 },
  /** Seconds before the first run of a fight, how long the runners take at most to get into place, and how much faster they fly there. */
  first: 2.5,
  gather: 6,
  hurry: 1.5,
  /** Two runs count as opposite when they are this far apart, in radians. Otherwise only one goes. */
  opposite: 2.2,
  run: {
    /** Seconds that the lane is shown, and its width. */
    warn: 3, width: 9,
    speed: 52,
    /** How far past its prey a run goes. */
    beyond: 14,
    /** How much of the prey's own flight a run allows for. Nothing would never hit a moving ship, 1 always. */
    lead: 0.35,
    reach: 7.5,
    color: '#ff8a3c',
  },
  /** Seconds that a skiff is burnt out, without engines and shields, after a hit, after a miss, and when the leader dies. */
  spent: { hit: 2.5, miss: 6.5, scattered: 6 },
};
const T = PACK_TUNING;

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const bearing = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(to.x - from.x, to.z - from.z);
/** Where a side of a ship points, seen from its nose. +X is on the left. */
const POINTS: Record<ShieldArcKey, number> = { front: 0, port: Math.PI / 2, back: Math.PI, starboard: -Math.PI / 2 };

export class Pack {
  private wait = T.first;
  /** Where the circle begins, as a direction in the world. */
  private base = Math.random() * 6;
  private runners: ShipEntity[] = [];
  private gathering = 0;
  private flying: ShipEntity[] = [];

  constructor(private readonly zone: HuntingZoneController) {}

  /** Once per step, with the members that are in the fight. */
  think(dt: number, members: ShipEntity[]) {
    this.flying = members;
    if (!members.length) {
      this.wait = T.first;
      this.runners = [];
      return;
    }
    this.base += T.drift * dt;
    if (members.some((m) => m.mob!.cast || m.mob!.run)) return;
    this.runners = this.runners.filter((m) => members.includes(m));
    if (this.runners.length) {
      this.gathering += dt;
      const ready = this.off(this.runners[0]) < 0.4 && this.areOpposite();
      if (!ready && this.gathering < T.gather) return;
      if (!this.areOpposite()) this.runners.length = 1;
      this.begin();
      return;
    }
    this.wait -= dt;
    if (this.wait <= 0) this.choose();
  }

  private get leader() {
    return this.flying.find((m) => m.mob!.def.pack!.leads);
  }

  private preyOf(ship: ShipEntity): Pilot | undefined {
    return this.zone.pilotById(ship.mob!.prey);
  }

  /** Who goes next: those who have waited longest, and the leader itself only when nobody else is left. */
  private choose() {
    const { leader } = this;
    const able = this.flying.filter((m) => m.mob!.vent <= 0 && m.mob!.prey && (m !== leader || this.flying.length === 1));
    if (!able.length) return;
    able.sort((a, b) => a.mob!.ran - b.mob!.ran);
    this.runners = able.slice(0, leader && leader !== able[0] ? 2 : 1);
    this.gathering = 0;
    const prey = this.preyOf(this.runners[0]);
    if (!prey) return;
    // The leader looks for the weakest shield, skiffs on their own just go
    if (!leader) return;
    const { shields, rotation } = prey.ship;
    const [weakest] = (Object.keys(POINTS) as ShieldArcKey[]).sort((a, b) => shields[a].current / (shields[a].max || 1) - shields[b].current / (shields[b].max || 1));
    if (shields[weakest].current < shields[weakest].max * 0.95) this.base = rotation.y + POINTS[weakest];
    // The nearer of the two takes the first place
    if (this.runners.length === 2) this.runners.sort((a, b) => Math.abs(wrap(this.where(a) - this.base)) - Math.abs(wrap(this.where(b) - this.base)));
  }

  private areOpposite(): boolean {
    const [a, b] = this.runners;
    return !b || Math.abs(wrap(this.where(a) - this.where(b))) > T.opposite;
  }

  /** The lanes are marked, all at the same time. */
  private begin() {
    const { run } = T;
    const { leader } = this;
    this.runners.forEach((ship) => {
      const mob = ship.mob!;
      const prey = this.preyOf(ship);
      if (!prey) return;
      const { linearVelocity: v } = ShipFlightController.getFlightState(prey.ship);
      const time = run.warn * run.lead;
      const at = { x: prey.ship.position.x + v.x * time, z: prey.ship.position.z + v.z * time };
      const angle = bearing(ship.position, at);
      const length = Math.hypot(at.x - ship.position.x, at.z - ship.position.z) + run.beyond;
      mob.cast = { name: 'Attack Run', shape: 'lane', x: ship.position.x, z: ship.position.z, angle, length, width: run.width, color: run.color, left: run.warn, total: run.warn, hurt: 0 };
      mob.ran = this.zone.time;
    });
    const mine = this.runners.some((m) => m.mob!.prey === this.zone.player.ship.id);
    if (mine) soundManager.playCastWarning(this.runners.length > 1);
    if (mine && leader && this.runners.length > 1) this.zone.say(leader.position, 'Pincer!', 'note', '#ffb347');
    this.runners = [];
    this.wait = leader ? T.rest.led : T.rest.loose;
  }

  /** The leader is gone: everybody drops what they were doing. */
  scatter(engine: SpaceCombatEngine) {
    this.flying.forEach((ship) => {
      if (ship.isDestroyed) return;
      ship.mob!.cast = null;
      if (ship.mob!.run) this.stopRun(ship);
      this.burnOut(ship, T.spent.scattered);
      engine.emitEffect({ kind: 'sparks', position: { ...ship.position }, color: T.run.color, count: 14, surface: 'hull' });
    });
    this.runners = [];
    this.wait = T.spent.scattered + 2;
  }

  /** Its speed goes with it, or it would drift on for a hundred metres. */
  private stopRun(ship: ShipEntity) {
    const { linearVelocity } = ShipFlightController.getFlightState(ship);
    ship.mob!.run = null;
    ship.shipClass.maxSpeed = ship.mob!.def.speed;
    ship.speed = ship.targetSpeed = 0;
    linearVelocity.x *= 0.12;
    linearVelocity.z *= 0.12;
  }

  private burnOut(ship: ShipEntity, seconds: number) {
    const mob = ship.mob!;
    if (mob.vent <= 0) {
      mob.kept = SIDES.map((side) => ship.shields[side].current);
      SIDES.forEach((side) => (ship.shields[side].current = 0));
    }
    mob.vent = Math.max(mob.vent, seconds);
  }

  /** One member, once per step. */
  fly(dt: number, engine: SpaceCombatEngine, ship: ShipEntity, prey: Pilot, power: number) {
    const mob = ship.mob!;
    const { def } = mob;
    if (mob.run) return this.dash(dt, engine, ship, power);
    if (mob.vent > 0) {
      mob.vent -= dt;
      ship.targetSpeed = 0;
      ship.targetAngularVelocity = 0;
      if (mob.vent <= 0) SIDES.forEach((side, i) => (ship.shields[side].current = mob.kept[i]));
      return;
    }
    if (mob.cast) {
      const { cast } = mob;
      ship.targetSpeed = 0;
      ship.targetAngularVelocity = clamp(wrap(cast.angle - ship.rotation.y) * 4, -2, 2);
      cast.left -= dt;
      if (cast.left > 0) return;
      mob.cast = null;
      mob.run = { angle: cast.angle, left: cast.length, struck: [], at: prey.ship.id };
      engine.emitEffect({ kind: 'burst', shipId: ship.id });
      return;
    }

    // Along the circle to its place in it
    const spot = this.place(ship);
    const { position } = prey.ship;
    const now = this.where(ship);
    const next = now + clamp(wrap(spot.angle - now), -0.7, 0.7);
    const far = Math.hypot(position.x - ship.position.x, position.z - ship.position.z);
    const r = far > spot.ring * 1.6 ? spot.ring : clamp(spot.ring, far - 14, far + 14);
    const to = { x: position.x + Math.sin(next) * r, z: position.z + Math.cos(next) * r };
    const left = Math.hypot(to.x - ship.position.x, to.z - ship.position.z);
    const speed = def.speed * (this.runners.includes(ship) ? T.hurry : 1);
    ship.shipClass.maxSpeed = speed;
    this.zone.steer(ship, to, Math.min(speed, 3 + left * 0.8));
    this.zone.keepApart(dt, ship, mob);
    mob.attackIn -= dt;
    if (!def.attack || mob.attackIn > 0 || far > def.attack.range) return;
    mob.attackIn = def.attack.cooldown * (0.85 + Math.random() * 0.35);
    this.zone.shoot(engine, ship, prey.ship, def.attack.damage * power, def.attack.color, def.attack.pulse ?? 1);
  }

  private dash(dt: number, engine: SpaceCombatEngine, ship: ShipEntity, power: number) {
    const mob = ship.mob!;
    const run = mob.run!;
    const { speed, reach } = T.run;
    const flight = ShipFlightController.getFlightState(ship);
    ship.shipClass.maxSpeed = speed;
    ship.rotation.y = run.angle;
    ship.speed = ship.targetSpeed = speed;
    ship.targetAngularVelocity = 0;
    flight.angularVelocity = 0;
    flight.linearVelocity.x = Math.sin(run.angle) * speed;
    flight.linearVelocity.z = Math.cos(run.angle) * speed;
    run.left -= speed * dt;
    this.zone.pilots.forEach((pilot) => {
      const { ship: struck } = pilot;
      if (struck.isDestroyed || pilot.safe || run.struck.includes(struck.id)) return;
      if (Math.hypot(struck.position.x - ship.position.x, struck.position.z - ship.position.z) > reach) return;
      run.struck.push(struck.id);
      const damage = mob.def.pack!.damage * power;
      engine.applyDamage(ship, struck, damage, 'mob_blast');
      engine.emitEffect({ kind: 'sparks', position: { ...struck.position }, color: T.run.color, count: 18, surface: 'energy' });
      if (pilot === this.zone.player) this.zone.say(struck.position, `-${Math.round(damage)}`, 'hurt');
    });
    if (run.left > 0) return;
    const hit = run.struck.length > 0;
    this.stopRun(ship);
    this.burnOut(ship, hit ? T.spent.hit : T.spent.miss);
    mob.attackIn = 1;
    if (!hit && run.at === this.zone.player.ship.id) this.zone.say(ship.position, 'Missed', 'note', '#8fe9ff');
  }

  /** The direction of a member, seen from its prey. */
  private where(ship: ShipEntity): number {
    const prey = this.preyOf(ship);
    return prey ? bearing(prey.ship.position, ship.position) : 0;
  }

  /** How far a member is from its place, in radians. */
  private off(ship: ShipEntity): number {
    return Math.abs(wrap(this.place(ship).angle - this.where(ship)));
  }

  /** Runners take opposite sides, the others stand between them. */
  private place(ship: ShipEntity): { angle: number; ring: number } {
    const ring = ship.mob!.def.pack!.leads ? T.leaderRing : T.ring;
    const running = this.runners.indexOf(ship);
    if (this.runners.length) {
      const others = this.flying.filter((m) => !this.runners.includes(m));
      // The second one goes by where the first one is, not by where it should be
      if (running === 1) return { angle: this.where(this.runners[0]) + Math.PI, ring };
      return { angle: running === 0 ? this.base : this.base + Math.PI / 2 + others.indexOf(ship) * Math.PI, ring };
    }
    return { angle: this.base + (this.flying.indexOf(ship) / this.flying.length) * Math.PI * 2, ring };
  }
}
