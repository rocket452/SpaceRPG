/** The Rampart: a guard ship. It raises a wall of light that stops enemy shots, and drags single enemies in front of its fleet. */
import { soundManager } from '../../audio/soundManager';
import type { ShipEntity } from '../../types';
import { bearing, gap, type Spot, wrap } from './craft';
import { type TrickButton, Tricks, type WarShip } from './tricks';

export const RAMPART: WarShip = {
  classId: 'guard_rampart', title: 'Rampart', role: 'Guard',
  pitch: 'Shields its fleet with a wall of light and drags enemies out of their group. Its own guns are weak.',
  hull: 650, shield: 164, ranges: 52, wait: 13,
  sides: { front: 1.35, port: 1, starboard: 1, back: 0.75 },
  weapons: { rampart_bow: { baseDamage: 88, cooldown: 3.8 }, rampart_port_turret: { baseDamage: 60, cooldown: 3.6 }, rampart_starboard_turret: { baseDamage: 60, cooldown: 3.6 } },
  skill: { name: 'Wall', hint: 'A wall of light in front of you that stops enemy shots' },
  special: { ability: 'tow', name: 'Tow', hint: 'Drags an enemy in front of your guns', cooldown: 15 },
};

export const WALL = {
  /** Metres in front of the ship, and half of its width in radians seen from there. */
  out: 19, half: 1.2,
  strength: [0, 800, 1050, 1350, 1750], level: 0.08, time: [0, 9, 10, 11, 12],
  /** For every point of damage that it stops. */
  xp: 0.05, pay: 0.06,
  /** Share of it that goes back to whoever fired. */
  back: 0.5,
  /** While it stands, ships of its fleet this close take so much less of everything that gets past it. */
  near: 70, shelter: 0.3,
};
export const TOW = {
  reach: 72, ahead: 1.35,
  /** Metres in front of the ship where the prey ends up, how fast it gets there, and how long it may take. */
  to: 13, speed: 30, time: 3,
  hold: [0, 2.5, 3, 3.5, 4], more: [0, 0.25, 0.32, 0.4, 0.5],
};
const sooner = (r: number) => (r > 1 ? `, and it is ready ${[0, 0, 12, 23, 33][r]}% sooner` : '');
export const RAMPART_TEXTS: [(rank: number) => string, (rank: number) => string] = [
  (r) => `A wide wall in front of you that stops ${WALL.strength[r]} damage or lasts ${WALL.time[r]} s, and throws ${Math.round(WALL.back * 100)}% of it back. Your ships shoot out through it, and those near you take ${Math.round(WALL.shelter * 100)}% less damage${sooner(r)}`,
  (r) => `Drags an enemy ship within ${TOW.reach} m in front of you. It cannot get away for ${TOW.hold[r]} s and takes ${Math.round(TOW.more[r] * 100)}% more damage from everybody${sooner(r)}`,
];

export interface Hit { angle: number; at: number }

export class Rampart extends Tricks {
  wall: { left: number; strength: number; most: number } | null = null;
  /** Where the wall was hit last, for the picture. */
  readonly hits: Hit[] = [];
  /** Whom it drags. */
  prey: { ship: ShipEntity; left: number } | null = null;
  /** Damage that the wall stopped. */
  stopped = 0;
  private spark = 0;

  skill(): boolean {
    if (this.wall) {
      this.drop();
      return true;
    }
    if (this.skillLeft > 0) return false;
    const { ranks, level } = this.hero;
    const most = Math.round(WALL.strength[ranks.skill] * (1 + WALL.level * (level - 1)));
    this.wall = { left: WALL.time[ranks.skill], strength: most, most };
    this.hits.length = 0;
    this.war.heard(this.at, () => soundManager.playAbilityUse());
    return true;
  }
  private drop() {
    this.wall = null;
    this.skillLeft = this.skillTotal;
  }

  /** Where a line from outside meets the wall, if it does. From the inside everything passes. */
  meets(from: Spot, to: Spot): Spot | null {
    if (!this.wall || this.ship.isDestroyed) return null;
    const { at } = this;
    const [ox, oz] = [from.x - at.x, from.z - at.z];
    if (Math.hypot(ox, oz) <= WALL.out) return null;
    const [dx, dz] = [to.x - from.x, to.z - from.z];
    const a = dx * dx + dz * dz;
    const b = ox * dx + oz * dz;
    const c = ox * ox + oz * oz - WALL.out ** 2;
    const root = b * b - a * c;
    if (a < 1e-6 || root < 0) return null;
    const t = (-b - Math.sqrt(root)) / a;
    if (t < 0 || t > 1) return null;
    const spot = { x: from.x + dx * t, z: from.z + dz * t };
    return Math.abs(wrap(bearing(at, spot) - this.ship.rotation.y)) < WALL.half ? spot : null;
  }
  /** The wall takes a shot. What it cannot hold any more is lost with it. */
  take(damage: number, spot: Spot, from?: ShipEntity) {
    const { wall, war } = this;
    if (!wall) return;
    const got = Math.min(wall.strength, damage);
    wall.strength -= got;
    this.stopped += got;
    this.hits.push({ angle: wrap(bearing(this.at, spot) - this.ship.rotation.y), at: war.time });
    if (this.hits.length > 4) this.hits.shift();
    war.fizzle(spot, this.mine ? `${Math.round(got)} stopped` : null);
    this.reap(got, WALL.xp, WALL.pay);
    if (from && !from.isDestroyed) {
      war.ray(this.ship, spot, from.position, '#8ff7e0', 0.7, 0.3, 'phaser');
      war.hit(this.hero, from, got * WALL.back, 'mirror', undefined, 0.3, undefined, spot);
    }
    if (wall.strength > 0) return;
    this.drop();
    war.heard(this.at, () => soundManager.playFaceBreak());
    this.say('The wall is down', false);
  }

  /** Whom Q would drag here: the target, or the closest one ahead. Nothing moves a station or the Colossus. */
  catchable(): ShipEntity | null {
    const { war, ship, hero } = this;
    const fits = (s: ShipEntity) => !s.craft?.station && !(s.mob && s.craft?.def.size === 'large') && gap(s.position, ship.position) < TOW.reach
      && Math.abs(wrap(bearing(ship.position, s.position) - ship.rotation.y)) < TOW.ahead;
    const near = war.foesNear(hero.side, ship.position, TOW.reach).filter(fits);
    return near.find((s) => s.id === ship.targetId) ?? near.sort((a, b) => gap(a.position, ship.position) - gap(b.position, ship.position))[0] ?? null;
  }
  special(): boolean {
    if (this.specialLeft > 0) return false;
    const prey = this.catchable();
    if (!prey) return this.say('No enemy ship ahead that you could tow');
    this.prey = { ship: prey, left: TOW.time };
    this.specialLeft = this.specialTotal;
    this.spark = 0;
    this.hero.lastShot = this.war.time;
    if (this.mine) this.ship.targetId = prey.id;
    this.war.heard(this.at, () => soundManager.playAbilityUse());
    return true;
  }

  protected update(dt: number) {
    if (this.wall && (this.wall.left -= dt) <= 0) this.drop();
    if (this.prey) this.drag(dt, this.prey);
  }
  private drag(dt: number, prey: { ship: ShipEntity; left: number }) {
    const { war, ship, hero } = this;
    const { ship: caught } = prey;
    if (caught.isDestroyed) {
      this.prey = null;
      return;
    }
    const way = ship.rotation.y;
    const to = { x: ship.position.x + Math.sin(way) * TOW.to, z: ship.position.z + Math.cos(way) * TOW.to };
    const far = gap(caught.position, to);
    const step = Math.min(far, TOW.speed * (caught.craft?.def.size === 'large' ? 0.6 : 1) * dt);
    if (far > 0.1) {
      caught.position.x += ((to.x - caught.position.x) / far) * step;
      caught.position.z += ((to.z - caught.position.z) / far) * step;
    }
    war.stall(caught, 0.4);
    this.spark -= dt;
    if (this.spark <= 0) {
      this.spark = 0.45;
      war.beam(ship, caught, '#ffc861', 1.2, 0.6, 'siphon');
    }
    prey.left -= dt;
    if (far - step > 3 && prey.left > 0) return;
    this.prey = null;
    const rank = hero.ranks.special;
    war.stall(caught, TOW.hold[rank]);
    war.expose(caught, TOW.more[rank], TOW.hold[rank] + 1);
    if (this.mine) war.say({ ...caught.position, y: 4 }, `Takes ${Math.round(TOW.more[rank] * 100)}% more damage`, 'crit', '#ffc861');
  }
  lose() {
    this.prey = null;
    if (this.wall) this.drop();
  }

  status(): string | null {
    const { wall, prey } = this;
    if (prey) return `Towing the ${prey.ship.craft ? this.war.describe(prey.ship) : 'enemy hero'}`;
    return wall ? `The wall holds ${Math.ceil(wall.strength)} more damage, ${Math.ceil(wall.left)} s. Keep it towards the enemy` : null;
  }
  button(): TrickButton {
    const { wall } = this;
    return { key: wall ? 'E lowers it' : 'E', active: !!wall, charge: wall ? wall.strength / wall.most : 0, fill: 'bg-[#1f6a72]' };
  }
  hint(): string | null {
    return this.stopped > 300 ? null : 'Stay between your fleet and the enemy. E raises a wall in front of you that stops their shots, and your fleet shoots through it.';
  }
  tally(): [string, number] {
    return ['Damage stopped by the hero', this.stopped];
  }
}
