import { soundManager } from '../../audio/soundManager';
import type { ShipEntity } from '../../types';
import { ShipFlightController } from '../ShipFlightController';
import { bearing, gap, gapTo, wrap, type Spot } from './craft';
import type { Hero } from './heroes';
import { Tricks, type WarShip } from './tricks';
import type { WarController } from './WarController';

export const KESTREL: WarShip = {
  classId: 'tactical_kestrel', title: 'Kestrel', role: 'Frigate',
  pitch: 'Strip shields with pulse fire, then bring the spinal cannon to bear.',
  hull: 600, shield: 115, sides: { front: 145 / 115, port: 1, starboard: 1, back: 85 / 115 },
  ranges: 60, weapons: { kestrel_spine: { baseDamage: 95, cooldown: 7, range: 70 } },
  skill: { name: 'Power Routing', hint: 'Cycle weapons, shields and engines' }, wait: 3,
  special: { ability: 'concussion', name: 'Concussion', hint: 'Hold Q to aim along your bow, release to fire', cooldown: 14 },
};
export const MODES = ['Weapons', 'Shields', 'Engines'] as const;
const LIGHTS = { Weapons: '#ff5828', Shields: '#3bafff', Engines: '#ffcd30' };
export type Mode = typeof MODES[number];
export const ROUTE = {
  reload: [0, 15, 20, 25, 30], recharge: [0, 40, 55, 70, 85], speed: [0, 12, 16, 20, 24],
  focus: [0, 3, 4, 5, 6], time: [0, 10, 13, 16], cooldown: [120, 120, 105, 90],
};
export const MISSILE = { range: 95, speed: 48, burst: 13, damage: [0, 90, 140, 190, 240], slow: [0, 2, 2.5, 3, 3.5] };

export class Kestrel extends Tricks {
  mode: Mode = 'Weapons';
  stacks = 0;
  focusLeft = 0;
  private focusId: string | null = null;
  private hits = 0;
  private readonly base;
  aiming = false;
  missile?: Spot & { way: number; left: number; rank: number };

  constructor(war: WarController, hero: Hero) {
    super(war, hero);
    this.base = hero.ship.shipClass;
    this.apply();
  }
  get overdrive() { return this.hero.ult.left > 0; }
  get bonus() { return ROUTE.focus[this.hero.ranks.passive] * this.stacks; }
  get protection() { return this.mode === 'Shields' || this.overdrive ? 0.9 : 1; }
  get skillTotal() { return 3; }
  get specialTotal() { return 14 * (1 - this.hero.effects.cool); }

  route(mode: Mode) {
    if (this.ship.isDestroyed || this.skillLeft || this.overdrive || this.mode === mode || this.war.result) return false;
    this.mode = mode;
    this.skillLeft = this.skillTotal;
    this.apply();
    if (this.mine) soundManager.playAbilityUse();
    return true;
  }
  skill(reverse = false) { return this.route(MODES[(MODES.indexOf(this.mode) + (reverse ? 2 : 1)) % 3]); }

  /** Derive from the original hull each time. Preserve throttle and partial reloads. */
  apply() {
    const { mode, overdrive: all, ship, base } = this;
    const rank = this.hero.ranks.skill;
    ship.engineColour = all ? '#ffffff' : LIGHTS[mode];
    ship.reloadRate = all || mode === 'Weapons' ? 1 + ROUTE.reload[rank] / 100 : mode === 'Shields' ? 0.85 : 1;
    ship.rechargeRate = all || mode === 'Shields' ? 1 + ROUTE.recharge[rank] / 100 : mode === 'Weapons' ? 0.65 : 1;
    const engines = all || mode === 'Engines';
    const maxSpeed = base.maxSpeed * (engines ? 1 + ROUTE.speed[rank] / 100 : 1);
    if (ship.shipClass.maxSpeed !== maxSpeed) {
      ship.targetSpeed *= maxSpeed / ship.shipClass.maxSpeed;
      ship.shipClass = engines ? { ...base, maxSpeed, acceleration: base.acceleration * 1.25, turnRate: base.turnRate * 1.25 } : base;
    }
  }

  power(target: ShipEntity) {
    const output = this.overdrive || this.mode === 'Weapons' ? 1.08 : this.mode === 'Engines' ? 0.8 : 1;
    return output * (target.id === this.focusId ? 1 + this.bonus / 100 : 1);
  }
  lock(target: ShipEntity, full = false) {
    if (!this.hero.ranks.passive && !full) return;
    this.stacks = full ? 5 : target.id === this.focusId ? Math.min(5, this.stacks + 1) : 1;
    this.focusId = target.id;
    this.focusLeft = 6;
  }
  private clear() { this.stacks = this.focusLeft = 0; this.focusId = null; }

  beginAim() { this.aiming = !this.ship.isDestroyed && !this.specialLeft; }
  releaseAim() { if (this.aiming) this.special(); }
  special() {
    this.aiming = false;
    if (this.ship.isDestroyed || this.specialLeft || this.war.result) return false;
    const { x, z } = this.at;
    this.missile = { x, z, way: this.ship.rotation.y, left: MISSILE.range, rank: this.hero.ranks.special };
    this.specialLeft = this.specialTotal;
    this.hero.lastShot = this.war.time;
    this.war.heard(this.at, () => soundManager.playTorpedoLaunch(false));
    return true;
  }

  private fly(dt: number) {
    const shot = this.missile!;
    const { war, hero } = this;
    // Short steps prevent a fast missile skipping thin targets on slow frames.
    let travel = Math.min(shot.left, MISSILE.speed * dt);
    while (travel > 0) {
      const d = Math.min(1.5, travel);
      const next = { x: shot.x + Math.sin(shot.way) * d, z: shot.z + Math.cos(shot.way) * d };
      if (war.blocked(shot, next) || war.stopMissile(hero, shot, next, MISSILE.damage[shot.rank])) {
        this.missile = undefined;
        return;
      }
      Object.assign(shot, next);
      travel -= d;
      shot.left -= d;
      const direct = war.foesNear(hero.side, shot, 4, 'all').find(s => gapTo(s, shot) <= (s.craft?.station ? 1 : s.craft?.def.room ?? 4));
      if (!direct && shot.left > 0) continue;
      this.missile = undefined;
      war.flash({ kind: 'explosion', position: { x: shot.x, y: 0, z: shot.z }, size: 7 });
      war.heard(shot, () => soundManager.playExplosion());
      for (const foe of war.foesNear(hero.side, shot, MISSILE.burst, 'all')) {
        const share = foe === direct ? 1 : 0.5;
        const dealt = war.hit(hero, foe, MISSILE.damage[shot.rank] * share, 'concussion', undefined, 0.3, undefined, shot);
        if (!dealt) continue;
        this.hits++;
        if (!foe.craft?.station && !foe.isDestroyed) {
          const duration = MISSILE.slow[shot.rank] * share;
          foe.concussion = Math.max(foe.concussion ?? 0, duration);
        }
      }
      return;
    }
  }

  pilot(foe: ShipEntity, danger: number, friends: number) {
    const far = gapTo(foe, this.at);
    this.route(danger > friends * 1.25 && far < 50 ? 'Shields' : far > 65 ? 'Engines' : 'Weapons');
    const v = ShipFlightController.getFlightState(foe).linearVelocity;
    const t = far / MISSILE.speed;
    const way = bearing(this.at, { x: foe.position.x + v.x * t, z: foe.position.z + v.z * t });
    if (far < 93 && Math.abs(wrap(way - this.ship.rotation.y)) < 0.09 && !this.war.blocked(this.at, foe.position)) this.special();
    return { heading: way, pace: far > 48 ? 1 : far < 26 ? -0.25 : 0.22 };
  }

  protected update(dt: number) {
    this.apply();
    if (this.focusId && ((this.focusLeft -= dt) <= 0 || this.ship.targetId !== this.focusId || !this.war.find(this.focusId))) this.clear();
    if (this.missile) this.fly(dt);
  }
  lose() {
    this.aiming = false;
    this.missile = undefined;
    this.clear();
    this.mode = 'Weapons';
    this.skillLeft = 0;
    this.apply();
  }
  status() { return this.aiming ? 'A / D to lead with the bow · release Q to fire' : null; }
  button() { return { key: this.overdrive ? 'All systems' : 'E · ' + this.mode, dim: this.overdrive }; }
  hint() { return this.hits ? null : 'Point your bow ahead of the target. Hold Q to aim, release to fire.'; }
  tally(): [string, number] { return ['Enemies hit by missiles', this.hits]; }
}
