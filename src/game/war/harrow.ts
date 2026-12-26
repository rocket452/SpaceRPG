/** The Harrow: a siege ship. It locks its legs, charges the lance between its rails, and fires it through everything in a long line. */
import { soundManager } from '../../audio/soundManager';
import type { ShipEntity } from '../../types';
import { ShipFlightController } from '../ShipFlightController';
import { ShipModelBuilder } from '../shipModelBuilder';
import { reachOf } from './belts';
import { bearing, clamp, coreOf, gap, gapTo, type Spot } from './craft';
import { type TrickButton, Tricks, type WarShip } from './tricks';

export const HARROW: WarShip = {
  classId: 'siege_harrow', title: 'Harrow', role: 'Siege',
  pitch: 'Stands still, charges its lance and shoots through everything in line. Slow, and soft from the sides.',
  hull: 620, shield: 160, ranges: 60, wait: 13,
  sides: { front: 1.5, port: 0.85, starboard: 0.85, back: 0.6 },
  weapons: { harrow_rails: { baseDamage: 107, cooldown: 4.8 }, harrow_port_gun: { baseDamage: 40, cooldown: 4 }, harrow_starboard_gun: { baseDamage: 40, cooldown: 4 } },
  skill: { name: 'Lance', hint: 'Locks you in place, charges and fires along your nose' },
  special: { ability: 'shove', name: 'Shove', hint: 'Throws everything close to you away', cooldown: 16 },
};

export const LANCE = {
  /** Seconds to charge it, metres that it reaches, and half of its width. */
  charge: 2.2, reach: 125, wide: 4.5,
  damage: [0, 180, 225, 270, 325],
  /** What is left of it behind every ship that it goes through. */
  after: 0.65,
  /** Times that against stations, which take less than others from a hero. */
  station: 1.5,
  /** Seconds until the next try after it was called off. */
  off: 3,
};
export const SHOVE = { reach: 40, far: [0, 28, 32, 36, 42], damage: [0, 50, 65, 85, 110], stall: 1.6, time: 0.7 };
const sooner = (r: number) => (r > 1 ? `, and it is ready ${[0, 0, 12, 23, 33][r]}% sooner` : '');
export const HARROW_TEXTS: [(rank: number) => string, (rank: number) => string] = [
  (r) => `Locks you in place for ${LANCE.charge} s, then fires along your nose: ${LANCE.damage[r]} damage to everything within ${LANCE.reach} m, a third less behind each ship, and ${Math.round((LANCE.station - 1) * 100)}% more to stations${sooner(r)}`,
  (r) => `Throws every enemy ship within ${SHOVE.reach} m ${SHOVE.far[r]} m away, for ${SHOVE.damage[r]} damage${sooner(r)}`,
];

export class Harrow extends Tricks {
  /** Seconds that the lance has charged, 0 while it does not. */
  charging = 0;
  /** Damage that it did so far. */
  done = 0;
  private shots = 0;

  /** How far it reaches from here: a moon stops it. */
  reach(): number {
    const { at, ship, war } = this;
    const [sin, cos] = [Math.sin(ship.rotation.y), Math.cos(ship.rotation.y)];
    return war.moons.reduce((far, { def, rim }) => {
      const [dx, dz] = [def.x - at.x, def.z - at.z];
      const along = dx * sin + dz * cos;
      const across = Math.abs(dx * cos - dz * sin);
      return along > 0 && across < rim ? Math.min(far, Math.max(8, along - Math.sqrt(rim * rim - across * across))) : far;
    }, reachOf(at, { x: at.x + sin * LANCE.reach, z: at.z + cos * LANCE.reach }));
  }

  skill(): boolean {
    if (this.charging) {
      this.charging = 0;
      this.skillLeft = Math.min(LANCE.off, this.skillTotal);
      this.say('Lance called off', false);
      return true;
    }
    if (this.skillLeft > 0) return false;
    this.charging = 0.001;
    this.war.heard(this.at, () => soundManager.playCastWarning(true));
    return true;
  }

  /** Everybody that the lance would hit from here. */
  inLine(): ShipEntity[] {
    const { at, ship, war, hero } = this;
    const reach = this.reach();
    const [sin, cos] = [Math.sin(ship.rotation.y), Math.cos(ship.rotation.y)];
    const middle = { x: at.x + (sin * reach) / 2, z: at.z + (cos * reach) / 2 };
    return war.foesNear(hero.side, middle, reach / 2 + 30, war.find(ship.targetId)?.mob ? 'all' : 'roused').filter((s) => {
      const [dx, dz] = [s.position.x - at.x, s.position.z - at.z];
      const along = dx * sin + dz * cos;
      const room = s.craft?.station ? coreOf(s) : ShipModelBuilder.getHullRadius(s.shipClass.modelType);
      return along > -2 && along < reach + room && Math.abs(dx * cos - dz * sin) < LANCE.wide + room;
    });
  }

  private release() {
    const { ship, hero, war } = this;
    const way = ship.rotation.y;
    const reach = this.reach();
    const at = (out: number): Spot => ({ x: ship.position.x + Math.sin(way) * out, z: ship.position.z + Math.cos(way) * out });
    const hits = this.inLine();
    war.ray(ship, at(6), at(reach), '#9ff4ff', 2.2, 0.9);
    war.flash({ kind: 'strike', shape: 'lane', position: { ...at(reach / 2), y: 0 }, angle: way, length: reach, width: LANCE.wide * 2, color: '#8fefff' });
    war.heard(ship.position, () => soundManager.playSunlance());
    hits.sort((a, b) => gap(a.position, ship.position) - gap(b.position, ship.position))
      .forEach((s, i) => (this.done += war.hit(hero, s, LANCE.damage[hero.ranks.skill] * LANCE.after ** i * (s.craft?.station ? LANCE.station : 1), 'lance')));
    if (!this.shots++ && !hits.length) this.say('Nothing was in line', false);
    hero.lastShot = war.time;
  }

  special(): boolean {
    if (this.specialLeft > 0) return false;
    const { ship, hero, war } = this;
    const rank = hero.ranks.special;
    this.specialLeft = this.specialTotal;
    war.heard(ship.position, () => soundManager.playBreach());
    war.flash({ kind: 'strike', shape: 'circle', position: { ...ship.position, y: 0 }, angle: 0, length: SHOVE.reach, width: SHOVE.reach, color: '#ffd27a' });
    war.foesNear(hero.side, ship.position, SHOVE.reach).filter((s) => !s.craft?.station).forEach((s) => {
      war.hit(hero, s, SHOVE.damage[rank], 'shove');
      if (s.isDestroyed) return;
      war.fling(s, bearing(ship.position, s.position), SHOVE.far[rank], SHOVE.time);
      war.stall(s, SHOVE.stall);
    });
    return true;
  }

  protected update(dt: number) {
    if (!this.charging) return;
    // The legs hold it. It can still turn a little, to aim
    const flight = ShipFlightController.getFlightState(this.ship);
    flight.engineInhibitorTimer = Math.max(flight.engineInhibitorTimer, 0.12);
    const slow = Math.exp(-7 * dt);
    flight.linearVelocity.x *= slow;
    flight.linearVelocity.z *= slow;
    this.ship.speed *= slow;
    this.charging += dt;
    if (this.charging < LANCE.charge) return;
    this.charging = 0;
    this.skillLeft = this.skillTotal;
    this.release();
  }
  lose() {
    this.charging = 0;
  }

  status(): string | null {
    if (!this.charging) return null;
    const count = this.inLine().length;
    return `The lance fires in ${Math.max(0.1, LANCE.charge - this.charging).toFixed(1)} s. ${count ? `${count} in line` : 'Nothing in line, turn your nose'}`;
  }
  button(): TrickButton {
    return { key: this.charging ? 'E calls it off' : 'E', active: this.charging > 0, charge: clamp(this.charging / LANCE.charge, 0, 1) };
  }
  hint(): string | null {
    const target = this.war.find(this.ship.targetId);
    if (this.shots || !target || gapTo(target, this.at) > LANCE.reach) return this.shots ? null : 'E is your lance: it reaches twice as far as your guns and breaks stations. You stand still while it charges.';
    return 'Point your nose at the target and press E. The lance goes through everything in line.';
  }
  tally(): [string, number] {
    return ['Damage by the lance', this.done];
  }
}
