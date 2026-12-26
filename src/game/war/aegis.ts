/**
 * The Aegis: a drone carrier. It builds up to three drone charges and launches them one at a time. The drones circle the
 * target close together with their noses at it, and without one they fly in a row ahead of the ship. Q lets every drone
 * fire a torpedo straight ahead, the way it faces. T calls the most damaged one back, which gives back part of a charge.
 * Shields stop most of a torpedo, so the pilot waits until the drones pass the side that the twin cannons have opened.
 */
import { soundManager } from '../../audio/soundManager';
import type { Projectile, ShieldArcKey, ShipEntity, Weapon } from '../../types';
import { ShipModelBuilder } from '../shipModelBuilder';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import { bearing, clamp, coreOf, crosses, gap, gapTo, roll, type Spot, wrap } from './craft';
import { PASSIVE } from './passives';
import { type TrickButton, Tricks, type WarShip } from './tricks';
import type { WarController } from './WarController';
import type { Side } from './warData';

const CANNONS: Weapon = {
  id: 'aegis_cannons', name: 'Twin cannons', type: 'heavy_cannon', firingArc: 'mount_bow', arcAngleDegrees: 120, localFacingAngle: 0,
  baseDamage: 115, against: { shield: 1, hull: 0.5 }, cooldown: 3.5, currentCooldown: 0, energyCost: 0, range: 62,
  color: '#3fb4ff', isTorpedo: false, isPulse: true, pulseCount: 2, pulseGap: 0.14, thickness: 1.6, soundName: 'phaser', mountAt: [0, -0.4, 4.6],
};

export const AEGIS: WarShip = {
  classId: 'drone_tender', title: 'Aegis', role: 'Drones',
  pitch: 'Launches drones one by one. They circle your target together, and on your word all of them fire torpedoes.',
  hull: 580, shield: 130, ranges: 62, wait: 2, weapons: {}, guns: [CANNONS],
  skill: { name: 'Launch drone', hint: 'Sends out a drone for one of your three charges' },
  special: { ability: 'volley', name: 'Torpedoes', hint: 'Every drone fires a torpedo straight ahead', cooldown: 10 },
};

export const DRONES = {
  /** Charges that it can hold, seconds that each takes, and what a drone that comes back is worth. */
  charges: 3, build: 14, back: 0.5,
  /** Drones in space at a time. */
  most: 6,
  /** Metres to a target up to which they leave the ship for it. */
  reach: 120,
  hp: [0, 100, 125, 155, 190], level: 0.07,
  speed: 27, turn: 3.4,
  /** The circle around a target: metres to its edge, metres between two drones, and how fast they go round, in radians. */
  out: 17, apart: 7, round: 0.3,
  /** The row ahead of the ship. */
  ahead: 15, row: 7,
  laser: { damage: [0, 8, 10, 12, 15], every: 3, cone: 0.5 },
};
export const VOLLEY = {
  damage: [0, 65, 80, 100, 122], speed: 52, reach: 78,
  /** What it does to a shield and to a bare hull. */
  on: { shield: 0.25, hull: 1 },
};
/** Its ultimate: every drone that flies into the target. */
export const BLAST = { damage: [0, 130, 170, 210], wide: 11 };
const sooner = (r: number) => (r > 1 ? `, and they are ready ${[0, 0, 12, 23, 33][r]}% sooner` : '');
export const AEGIS_TEXTS: [(rank: number) => string, (rank: number) => string] = [
  (r) => `Launches a drone with ${DRONES.hp[r]} hull that does ${DRONES.laser.damage[r]} damage every ${DRONES.laser.every} s. You hold ${DRONES.charges} charges, a new one takes ${DRONES.build} s, and ${DRONES.most} drones can fly. T calls the most damaged one back for half a charge`,
  (r) => `Every drone fires a torpedo straight ahead, the way it faces. Each does ${VOLLEY.damage[r]} damage to a hull and a quarter of that to a shield${sooner(r)}`,
];
const SIDE_NAMES: Record<ShieldArcKey, string> = { front: 'front', port: 'left side', starboard: 'right side', back: 'back' };

export interface Drone extends Spot {
  heading: number;
  hp: number;
  most: number;
  reload: number;
  /** In the row or on the circle, on its way back to the ship, or flying into the target. */
  job: 'fight' | 'home' | 'ram';
  /** The laser, for the picture. */
  flash: number;
  shot: Spot | null;
  /** Whom a torpedo would hit now, how far away that is, and whether that side has no shield. */
  mark: ShipEntity | null;
  far: number;
  open: boolean;
}

const offset = (at: Spot, way: number, far: number): Spot => ({ x: at.x + Math.sin(way) * far, z: at.z + Math.cos(way) * far });
const sideFrom = (ship: ShipEntity, from: Spot): ShieldArcKey => SpaceCombatEngine.calculateShieldArcHit(ship.position, ship.rotation.y, { ...from, y: 0 });
/** From the middle of a ship to where something that comes from there hits it. */
const edge = (ship: ShipEntity, from: Spot): number =>
  ship.shields[sideFrom(ship, from)].current > 0 ? ShipModelBuilder.getShieldRadius(ship.shipClass.modelType) : ShipModelBuilder.getHullRadius(ship.shipClass.modelType);

export class Aegis extends Tricks {
  /** Charges, with the part of the one that is being built. */
  stock = DRONES.charges;
  drones: Drone[] = [];
  /** Whom they circle. */
  foe: ShipEntity | null = null;
  done = 0;
  launched = 0;
  volleys = 0;
  recalls = 0;
  private round = 0;
  private defence = 0;
  private look = 0;

  get crew(): Drone[] {
    return this.drones.filter((d) => d.job === 'fight');
  }
  get buildTime(): number {
    return (DRONES.build * (1 - PASSIVE.bays.build[this.hero.ranks.passive])) / (1 + this.hero.effects.fabricator);
  }
  /** The one that T calls back. */
  get worst(): Drone | null {
    return this.crew.reduce<Drone | null>((worst, d) => (!worst || d.hp / d.most < worst.hp / worst.most ? d : worst), null);
  }

  skill(): boolean {
    if (this.skillLeft > 0) return false;
    if (this.drones.length >= DRONES.most) return this.say(`${DRONES.most} drones are out. T calls one back`);
    if (this.stock < 1) return this.say('No drone is ready yet');
    this.stock -= 1;
    this.skillLeft = this.skillTotal;
    this.launched++;
    this.release();
    return true;
  }

  private release() {
    const { ship, hero, war } = this;
    const most = Math.round(DRONES.hp[hero.ranks.skill] * (1 + DRONES.level * (hero.level - 1)));
    const at = offset(ship.position, ship.rotation.y, 3);
    if (this.foe && !this.crew.length) this.round = bearing(this.foe.position, at);
    this.drones.push({ ...at, heading: ship.rotation.y, hp: most, most, reload: roll(0.4, 1.6), job: 'fight', flash: 0, shot: null, mark: null, far: VOLLEY.reach, open: false });
    war.flash({ kind: 'bloom', position: { ...at, y: 2 }, size: 3, color: '#76ecff' });
    war.heard(ship.position, () => soundManager.playTorpedoLaunch());
  }

  /** T: the most damaged drone comes back. */
  recall(): boolean {
    const { worst } = this;
    if (this.ship.isDestroyed) return false;
    if (!worst) return this.say('No drones in space. E launches one');
    if (this.stock >= DRONES.charges) return this.say('All charges are full');
    worst.job = 'home';
    this.recalls++;
    return true;
  }

  /** Q: every drone fires straight ahead. */
  special(): boolean {
    if (this.specialLeft > 0) return false;
    const { crew, hero, war, ship } = this;
    if (!crew.length) return this.say('No drones in space. E launches one');
    this.specialLeft = this.specialTotal;
    this.volleys++;
    crew.forEach((d, i) => war.shoot({
      ownerId: ship.id, position: { ...offset(d, d.heading, 1.6), y: 2.5 }, velocity: { x: Math.sin(d.heading) * VOLLEY.speed, y: 0, z: Math.cos(d.heading) * VOLLEY.speed },
      damage: VOLLEY.damage[hero.ranks.special], launchDelay: i * 0.06, lifetime: VOLLEY.reach / VOLLEY.speed,
    }));
    war.heard(ship.position, () => soundManager.playTorpedoLaunch(true));
    hero.lastShot = war.time;
    return true;
  }

  /** F: they fly into the target and blow up. Says whether it can. */
  detonate(): boolean {
    if (!this.crew.length) return this.say('No drones in space. E launches one');
    if (!this.foe) return this.say(`Pick an enemy within ${DRONES.reach} m with Tab`);
    this.crew.forEach((d) => (d.job = 'ram'));
    this.stock = DRONES.charges;
    this.skillLeft = 0;
    return true;
  }

  private burst(d: Drone) {
    const { war, hero } = this;
    this.drones = this.drones.filter((other) => other !== d);
    war.flash({ kind: 'explosion', position: { x: d.x, y: 1.5, z: d.z }, size: 3.5 });
    war.heard(d, () => soundManager.playExplosion());
    const { damage, wide } = BLAST;
    war.foesNear(hero.side, d, wide, 'all').forEach((s) => (this.done += war.hit(hero, s, damage[hero.ranks.ultimate], 'drone_blast', undefined, 0.4, undefined, d)));
  }

  private hurt(d: Drone, damage: number) {
    d.hp -= damage * (1 - PASSIVE.bays.tough[this.hero.ranks.passive]);
    if (d.hp > 0 || !this.drones.includes(d)) return;
    this.drones = this.drones.filter((other) => other !== d);
    this.war.flash({ kind: 'explosion', position: { x: d.x, y: 2.5, z: d.z }, size: 1.6 });
  }
  blast(at: Spot, wide: number, damage: number) {
    [...this.drones].forEach((d) => gap(at, d) < wide && this.hurt(d, damage));
  }

  /** Every armed enemy shoots at the drone closest to it, and flak at all that are close together. */
  private underFire() {
    const { war, hero } = this;
    if (!this.drones.length) return;
    const middle = this.middle();
    war.foesNear(hero.side, middle, 75, 'all').forEach((s) => {
      if (s.craft && (s.craft.built < 1 || s.craft.muted > 0)) return;
      if ((s.mob && s !== this.foe && s.mob.mode !== 'fight') || s.craft?.kind === 'tender' || war.mightOf(s) <= 0) return;
      const near = this.drones.reduce<Drone | null>((best, d) => (!best || gap(d, s.position) < gap(best, s.position) ? d : best), null);
      if (!near) return;
      const far = gap(near, s.position);
      if (s.craft?.kind === 'flak') {
        if (far > 46) return;
        war.flash({ kind: 'bloom', position: { x: near.x, z: near.z, y: 3 }, size: 5, color: '#ff7956' });
        this.blast(near, 11, 9);
      } else if (far < 32) this.hurt(near, s.craft?.kind === 'turret' ? 9 : 5);
    });
  }

  private middle(): Spot {
    const { drones } = this;
    return { x: drones.reduce((sum, d) => sum + d.x, 0) / drones.length, z: drones.reduce((sum, d) => sum + d.z, 0) / drones.length };
  }

  /** What each torpedo would hit if they left now. */
  private aim() {
    const { war, hero } = this;
    for (const d of this.drones) {
      const end = offset(d, d.heading, VOLLEY.reach);
      d.mark = null;
      d.far = VOLLEY.reach;
      for (const s of war.foesNear(hero.side, offset(d, d.heading, VOLLEY.reach / 2), VOLLEY.reach / 2 + 8, 'all')) {
        const far = gap(d, s.position);
        const room = edge(s, d);
        if (far - room < d.far && crosses(d, end, s.position, room + 0.3)) [d.mark, d.far] = [s, Math.max(1, far - room)];
      }
      if (war.blocked(d, offset(d, d.heading, d.far))) d.mark = null;
      d.open = !!d.mark && d.mark.shields[sideFrom(d.mark, d)].current <= 0;
    }
  }

  protected update(dt: number) {
    const { ship, hero, war } = this;
    if (ship.isDestroyed) return;
    this.stock = Math.min(DRONES.charges, this.stock + dt / this.buildTime);
    const picked = war.find(ship.targetId);
    const foe = picked && picked.team !== ship.team && !hero.jump.running && gapTo(picked, ship.position) < DRONES.reach && war.canSee(hero.side, picked) ? picked : null;
    if (foe !== this.foe) {
      this.foe = foe;
      if (foe && this.drones.length) this.round = bearing(foe.position, this.middle());
    }
    this.round += DRONES.round * dt;

    const { crew } = this;
    const out = foe ? (foe.craft?.station ? coreOf(foe) : ShipModelBuilder.getShieldRadius(foe.shipClass.modelType)) + DRONES.out : 0;
    for (const d of [...this.drones]) {
      d.flash = Math.max(0, d.flash - dt);
      d.reload = Math.max(0, d.reload - dt);
      const place = crew.indexOf(d) - (crew.length - 1) / 2;
      let goal: Spot = ship.position;
      let { speed } = DRONES;
      let face: number | null = null;
      if (d.job === 'ram') {
        speed *= 2.4;
        if (foe) goal = foe.position;
        if (!foe || gap(d, goal) < edge(foe, d) + 1.5) {
          this.burst(d);
          continue;
        }
      } else if (d.job === 'home') speed *= 1.4;
      else if (foe) {
        goal = offset(foe.position, this.round + (place * DRONES.apart) / out, out);
        if (gap(d, foe.position) < out + 22) face = bearing(d, foe.position);
      } else {
        const front = offset(ship.position, ship.rotation.y, DRONES.ahead);
        goal = offset(front, ship.rotation.y + Math.PI / 2, -place * DRONES.row);
        // They keep up with a ship that jumps
        speed += Math.max(0, gap(d, goal) - 30) * 1.2;
        if (gap(d, goal) < 9) face = ship.rotation.y;
      }
      const far = gap(d, goal);
      const way = bearing(d, goal);
      const travel = Math.min(far, speed * dt);
      d.x += Math.sin(way) * travel;
      d.z += Math.cos(way) * travel;
      d.heading += clamp(wrap((face ?? way) - d.heading), -DRONES.turn * dt, DRONES.turn * dt);
      if (d.job === 'home' && far < 5) {
        this.drones = this.drones.filter((other) => other !== d);
        this.stock = Math.min(DRONES.charges, this.stock + DRONES.back);
        if (this.mine) war.say(ship.position, 'Drone back, half a charge', 'note');
      }
      if (foe && d.job === 'fight' && !d.reload && gap(d, foe.position) < out + 8 && Math.abs(wrap(bearing(d, foe.position) - d.heading)) < DRONES.laser.cone) {
        d.reload = DRONES.laser.every * roll(0.92, 1.08);
        d.flash = 0.18;
        d.shot = foe.position;
        this.done += war.hit(hero, foe, DRONES.laser.damage[hero.ranks.skill] * (1 + hero.effects.network), 'drone_laser', undefined, 0.2, undefined, d);
      }
    }
    if ((this.defence -= dt) <= 0) {
      this.defence += 0.5;
      this.underFire();
    }
    if ((this.look -= dt) <= 0) {
      this.look = 0.1;
      this.aim();
    }
  }
  lose() {
    this.drones.forEach((d) => this.war.flash({ kind: 'explosion', position: { x: d.x, y: 2.5, z: d.z }, size: 1.6 }));
    this.drones = [];
    this.foe = null;
    this.stock = DRONES.charges;
  }

  status(): string | null {
    const { crew, foe } = this;
    if (!crew.length || !foe) return null;
    const aimed = crew.filter((d) => d.mark === foe);
    if (!aimed.length) return 'Your drones are on their way';
    const side = sideFrom(foe, aimed[aimed.length >> 1]);
    const { current, max } = foe.shields[side];
    const open = aimed.filter((d) => d.open).length;
    return open ? `${open} of ${crew.length} drones face an open side${this.specialLeft ? '' : ': Q fires the torpedoes'}` : `Drones at its ${SIDE_NAMES[side]}, shield ${Math.ceil((current / (max || 1)) * 100)}%`;
  }
  button(): TrickButton {
    const whole = Math.floor(this.stock + 1e-6);
    return { key: `E, ${whole} of ${DRONES.charges}`, dim: !whole || this.drones.length >= DRONES.most };
  }
  hint(): string | null {
    const { worst } = this;
    if (!this.launched) return 'E launches a drone. You can hold three charges, and a new one is built every few seconds.';
    if (this.launched < 3 && this.stock >= 1) return 'E launches the next drone. They circle your target together.';
    if (!this.volleys) return 'Q: every drone fires a torpedo straight ahead. Wait until they face a side without a shield.';
    if (!this.recalls && worst && worst.hp < worst.most * 0.4 && this.stock < DRONES.charges) return 'T calls your most damaged drone back, and you get half a charge for it.';
    return null;
  }
  tally(): [string, number] {
    return ['Damage by the drones', this.done];
  }
}

/** Moves a torpedo of a drone. It never turns and hits the first enemy in its way. Returns whether it is gone. */
export function flyStraight(war: WarController, shot: Projectile, dt: number, side: Side, land: (mark: ShipEntity, from: Spot) => void): boolean {
  const { position, velocity } = shot;
  const from = { x: position.x, z: position.z };
  position.x += velocity.x * dt;
  position.z += velocity.z * dt;
  position.y += (0.4 - position.y) * Math.min(1, dt * 3);
  const mark = war.foesNear(side, position, 30, 'all').filter((s) => crosses(from, position, s.position, edge(s, from) + 0.3))
    .sort((a, b) => gap(a.position, from) - gap(b.position, from))[0];
  if (mark) land(mark, from);
  else if (war.blocked(from, position)) war.fizzle(position, null);
  else return false;
  return true;
}
