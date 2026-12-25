/** Flies a cruiser in the duel. It weighs up headings: which guns reach, which side that shows, and how long the turn takes. */
import type { ShieldArcKey, ShipEntity, Weapon } from '../../types';
import { around, pointNose } from '../helm';
import { SIDES, rechargeOf } from '../shieldRecharge';
import { ShipFlightController } from '../ShipFlightController';
import type { Duel, Fighter } from './Duel';
import { OPEN, Skill } from './duelData';

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
/** Bearing of each side from the nose. +X is on the left. */
const AT: Record<ShieldArcKey, number> = { front: 0, port: Math.PI / 2, back: Math.PI, starboard: -Math.PI / 2 };
/** Places where the enemy could be, as seen from the nose. */
const CHOICES = [0, 0.45, 0.95, 1.3, 1.6, 1.95, 2.5].flatMap((a) => (a ? [a, -a] : [a])).concat(Math.PI);
/** Seconds that a decision looks ahead. */
const AHEAD = 16;
const TURN = 0.42; // radians per second, about what the cruiser manages

export const bearingTo = (from: ShipEntity, to: { position: { x: number; z: number } }) => Math.atan2(to.position.x - from.position.x, to.position.z - from.position.z);
export const sideAt = (relative: number): ShieldArcKey => SIDES.reduce((best, side) => (Math.abs(wrap(relative - AT[side])) < Math.abs(wrap(relative - AT[best])) ? side : best));
const reaches = (w: Weapon, relative: number) => Math.abs(wrap(relative - w.localFacingAngle!)) <= (w.arcAngleDegrees! * Math.PI) / 360;
const perSecond = (guns: Weapon[], relative: number) => guns.reduce((sum, w) => sum + (!w.isTorpedo && reaches(w, relative) ? w.baseDamage / w.cooldown : 0), 0);

export class Captain {
  /** Where the enemy should be, as seen from the nose. */
  private wanted = 0;
  private look = 0;
  private sinceChange = 9;
  /** Seconds that a gun has been ready and on target. */
  private sighted = 0;
  /** Torpedoes that this captain has thought about, and whether it saw them. */
  private seen = new Map<string, boolean>();

  constructor(private readonly own: Fighter, private readonly skill: Skill) {}

  update(dt: number, duel: Duel) {
    const { ship } = this.own;
    const foe = duel.other(this.own);
    this.look -= dt;
    this.sinceChange += dt;
    if (this.look <= 0) {
      this.look = this.skill.think * (0.8 + Math.random() * 0.4);
      this.decide(foe);
      if (this.skill.recharges) rechargeOf(ship).to = this.worn();
    }
    this.dodge(duel);
    this.steer(foe, duel);
    this.shoot(dt, foe, duel);
  }

  private share = (ship: ShipEntity, side: ShieldArcKey) => ship.shields[side].current / ship.shields[side].max;

  private decide(foe: Fighter) {
    const { ship, loadout } = this.own;
    const now = wrap(bearingTo(ship, foe.ship) - ship.rotation.y);
    const far = this.distance(foe);
    const theirs = wrap(bearingTo(foe.ship, ship) - foe.ship.rotation.y);
    const open = this.share(foe.ship, sideAt(theirs)) < OPEN;
    const guns = foe.ship.weapons;
    // What comes in: what they can do now, and some of what they could do after a turn
    const fire = perSecond(guns, theirs) * 0.65 + Math.max(...CHOICES.map((c) => perSecond(guns, c))) * 0.35;
    const torpedo = ship.weapons.find((w) => w.isTorpedo)!;

    const { care } = this.skill;
    const worth = (relative: number) => {
      const turning = Math.min(AHEAD, Math.abs(wrap(relative - now)) / TURN + 0.8);
      const after = AHEAD - turning;
      let score = perSecond(ship.weapons, now) * turning * 0.6 + perSecond(ship.weapons, relative) * after;
      if (torpedo.currentCooldown < turning + 2 && reaches(torpedo, relative)) score += open ? torpedo.baseDamage * 2.4 : this.skill.patient ? 12 : 60;
      const hits = new Map<ShieldArcKey, number>();
      [[now, turning], [relative, after]].forEach(([at, time]) => hits.set(sideAt(at), (hits.get(sideAt(at)) ?? 0) + fire * time));
      hits.forEach((damage, side) => {
        const { current } = ship.shields[side];
        const held = Math.min(current, damage);
        // A worn side is worth more than a fresh one, and the hull most of all
        score -= held * (0.35 + 1.2 * (1 - this.share(ship, side)) * care) + (damage - held) * (0.35 + 1.35 * care);
      });
      score += Math.cos(relative) * (far - loadout.distance) * (far > loadout.distance ? 5 : 3);
      return score + (Math.random() - 0.5) * this.skill.noise * 340;
    };
    const best = CHOICES.map((choice) => ({ choice, score: worth(choice) })).reduce((a, b) => (b.score > a.score ? b : a));
    if (this.sinceChange < 3 || best.score < worth(this.wanted) + 45) return;
    this.wanted = best.choice;
    this.sinceChange = 0;
  }

  /** The most worn side that is not being shot at. */
  private worn(): ShieldArcKey | null {
    const { ship } = this.own;
    const facing = sideAt(this.wanted);
    const [side] = SIDES.filter((s) => s !== facing && this.share(ship, s) < 0.98).sort((a, b) => this.share(ship, a) - this.share(ship, b));
    return side ?? null;
  }

  private distance = (foe: Fighter) => Math.hypot(foe.ship.position.x - this.own.ship.position.x, foe.ship.position.z - this.own.ship.position.z);

  private steer(foe: Fighter, duel: Duel) {
    const { ship, loadout } = this.own;
    const far = this.distance(foe);
    const to = bearingTo(ship, foe.ship);
    const now = wrap(to - ship.rotation.y);
    let wanted = this.wanted;
    // At arm's length a ship on the nose is run into, so it goes past
    if (far < 24 && Math.abs(wanted) < 0.9) wanted = 0.9 * (Math.sign(now) || 1);
    const heading = to - wanted;
    pointNose(ship, heading + around(ship, duel.engine.asteroids, heading, 40));
    const top = ship.shipClass.maxSpeed;
    const off = Math.abs(wrap(heading - ship.rotation.y));
    const share = far > loadout.distance * 1.5 ? 1 : off > 0.7 ? 0.35 : Math.abs(wanted) < 0.9 && far < loadout.distance ? 0.3 : 0.65;
    ship.targetSpeed = top * share;
    if (this.skill.patient && far > loadout.distance + 45 && off < 0.3) ShipFlightController.startBoost(ship);
  }

  private dodge(duel: Duel) {
    const { ship } = this.own;
    const threat = duel.threat(this.own);
    if (!threat || threat.left > 4) return;
    if (!this.seen.has(threat.shot.id)) this.seen.set(threat.shot.id, Math.random() < this.skill.alert);
    if (!this.seen.get(threat.shot.id) || this.share(ship, threat.side) > 0.35) return;
    if (duel.intercept(this.own)) return;
    // Runs out of its way, which only works across its path
    const { velocity } = threat.shot;
    const across = Math.abs(Math.sin(Math.atan2(velocity.x, velocity.z) - ship.rotation.y));
    if (across > 0.6 && threat.left < 2.6) ShipFlightController.startBoost(ship);
  }

  private shoot(dt: number, foe: Fighter, duel: Duel) {
    const { ship } = this.own;
    // Captains press a key too, some later than others
    this.sighted = duel.readyGuns(this.own).length ? this.sighted + dt : 0;
    if (this.sighted > this.skill.trigger) duel.fire(this.own);
    const theirs = sideAt(wrap(bearingTo(foe.ship, ship) - foe.ship.rotation.y));
    const torpedo = ship.weapons.find((w) => w.isTorpedo)!;
    if (torpedo.currentCooldown > 0) return;
    this.own.ready += 1 / 60;
    if (!this.skill.patient || this.share(foe.ship, theirs) < OPEN || this.own.ready > 24) duel.launch(this.own);
  }
}
