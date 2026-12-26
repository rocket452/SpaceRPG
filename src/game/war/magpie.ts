/** The Magpie: a raider. It pulls crystal out of enemy miners and refineries, brings it home, and strikes from behind. */
import { soundManager } from '../../audio/soundManager';
import type { ShipEntity } from '../../types';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import { gap } from './craft';
import { dockNear, type TrickButton, Tricks, type WarShip } from './tricks';
import { otherSide } from './warData';

export const MAGPIE: WarShip = {
  classId: 'raider_magpie', title: 'Magpie', role: 'Raider',
  pitch: 'Steals crystal from the enemy and strikes from behind. It cannot take much.',
  hull: 445, shield: 102, ranges: 48, wait: 1.5,
  weapons: { magpie_claws: { baseDamage: 142, cooldown: 3.6 }, magpie_tail: { baseDamage: 36, cooldown: 3.4 } },
  skill: { name: 'Siphon', hint: 'Pulls crystal out of an enemy miner or refinery' },
  special: { ability: 'slip', name: 'Slip', hint: 'Hides you, and your next hits are much harder from behind', cooldown: 16 },
};

/** The first number of each list is never used, the others belong to the ranks of an upgrade. */
export const SIPHON = {
  /** Crystal that it can carry, and pulls in a second. */
  hold: [0, 110, 145, 190, 240], pull: [0, 11, 13.5, 16.5, 20],
  /** Metres from the edge of a miner or refinery to begin, and to go on. */
  reach: 36, keep: 45,
  dock: 12, unload: 60,
  /** Experience and credits for every crystal that it brings home. */
  xp: 1.1, pay: 0.9,
};
export const SLIP = {
  time: [0, 5, 6, 7, 8],
  /** More damage for a while after it, and this many times that from behind. */
  strike: 6, more: [0, 0.3, 0.4, 0.5, 0.65], behind: 2.5,
};
const pc = (n: number) => `${Math.round(n * 100)}%`;
export const MAGPIE_TEXTS: [(rank: number) => string, (rank: number) => string] = [
  (r) => `Pulls crystal out of an enemy miner or refinery, ${SIPHON.pull[r]} a second. The hold takes ${SIPHON.hold[r]}. Bring it to one of your refineries, and it belongs to your fleet`,
  (r) => `Nobody sees you for ${SLIP.time[r]} s, or until you fire. After it your hits do ${pc(SLIP.more[r])} more damage for ${SLIP.strike} s, and ${pc(SLIP.more[r] * SLIP.behind)} more from behind`,
];

export class Magpie extends Tricks {
  load = 0;
  /** What it pulls crystal out of. */
  from: ShipEntity | null = null;
  unloading = false;
  /** Seconds that its hits are still harder after a Slip. */
  strike = 0;
  /** Everything that it brought home. */
  brought = 0;
  private batch = 0;
  private loading = 0;
  private spark = 0;

  get hold(): number {
    return Math.round(SIPHON.hold[this.hero.ranks.skill] * (1 + this.hero.effects.dig));
  }
  get full(): boolean {
    return this.load >= this.hold - 0.01;
  }
  private far = (s: ShipEntity) => gap(s.position, this.at) - (s.craft!.station ? s.craft!.def.room : 0);
  private has = ({ isDestroyed, craft }: ShipEntity) => !isDestroyed && !!craft && ((craft.kind === 'miner' && craft.load >= 1) || (craft.kind === 'refinery' && craft.built >= 1));

  /** Whom E would take crystal from: the target, otherwise a loaded miner, otherwise a refinery. */
  source(): ShipEntity | null {
    const near = this.war.crafts[otherSide(this.hero.side)].filter((s) => this.has(s) && this.far(s) < SIPHON.reach);
    const rank = (s: ShipEntity) => (s.craft!.station ? 100 : 0) + this.far(s);
    return near.find((s) => s.id === this.ship.targetId) ?? near.sort((a, b) => rank(a) - rank(b))[0] ?? null;
  }

  skill(): boolean {
    if (this.from) {
      this.stop();
      return true;
    }
    if (this.skillLeft > 0) return false;
    if (this.full) return this.say('The hold is full');
    this.from = this.source();
    if (!this.from) return this.say('No enemy miner or refinery close by');
    this.spark = 0;
    if (this.mine) soundManager.playAbilityUse();
    return true;
  }
  private stop() {
    this.from = null;
    this.skillLeft = this.skillTotal;
  }

  special(): boolean {
    if (this.specialLeft > 0) return false;
    this.hero.slip = SLIP.time[this.hero.ranks.special];
    this.strike = 0;
    this.specialLeft = this.specialTotal;
    this.war.flash({ kind: 'bloom', position: { ...this.ship.position, y: 1 }, color: '#6fb8d8', size: 6 });
    if (this.mine) soundManager.playAbilityUse();
    this.war.lostSight(this.ship);
    return true;
  }
  private appear() {
    this.hero.slip = 0;
    this.strike = SLIP.strike;
    this.war.flash({ kind: 'bloom', position: { ...this.ship.position, y: 1 }, color: '#9fe8ff', size: 4 });
  }

  power(target: ShipEntity): number {
    if (this.strike <= 0 && this.hero.slip <= 0) return 1;
    const more = SLIP.more[this.hero.ranks.special];
    return 1 + more * (SpaceCombatEngine.calculateShieldArcHit(target.position, target.rotation.y, this.ship.position) === 'back' ? SLIP.behind : 1);
  }

  protected update(dt: number) {
    this.strike = Math.max(0, this.strike - dt);
    // A gun that is loading again has just been fired
    const loading = Math.max(...this.ship.weapons.map((w) => w.currentCooldown));
    if (this.hero.slip > 0 && ((this.hero.slip -= dt) <= 0 || loading > this.loading + 0.01)) this.appear();
    this.loading = loading;
    if (this.from) this.pull(dt, this.from);
    this.unload(dt);
  }

  private pull(dt: number, from: ShipEntity) {
    const { war, hero } = this;
    const craft = from.craft!;
    if (from.isDestroyed || this.far(from) > SIPHON.keep || (craft.kind === 'miner' && craft.load <= 0)) {
      // On to the next one, if there is one
      this.from = this.source();
      if (!this.from) this.stop();
      return;
    }
    let got = Math.min(this.hold - this.load, SIPHON.pull[hero.ranks.skill] * (1 + hero.effects.dig) * dt);
    if (craft.kind === 'miner') {
      got = Math.min(got, craft.load);
      craft.load -= got;
      craft.stalled = Math.max(craft.stalled, 0.4);
    } else war.commanders[otherSide(hero.side)].rob(got, from);
    this.load += got;
    // Nobody notices it while it is hidden
    if (hero.slip <= 0) hero.lastShot = craft.lastHit = war.time;
    this.spark -= dt;
    if (this.spark <= 0) {
      this.spark = 0.75;
      war.beam(from, this.ship, '#ffd27a', 1, 0.9, 'siphon');
    }
    if (!this.full) return;
    this.stop();
    this.say(`Hold full: ${Math.round(this.load)} crystal`, false);
    if (this.mine) soundManager.playPickup();
  }

  private unload(dt: number) {
    const { war, hero } = this;
    const dock = this.load > 0 && !this.from ? dockNear(war, hero.side, this.at, SIPHON.dock) : undefined;
    this.unloading = !!dock;
    if (dock) {
      const got = Math.min(this.load, SIPHON.unload * dt);
      this.load -= got;
      this.batch += got;
      this.brought += got;
      war.commanders[hero.side].earn(got);
      this.spark -= dt;
      if (this.spark <= 0) {
        this.spark = 0.45;
        war.beam(this.ship, dock, '#8ff7e0', 0.8, 0.6, 'repair');
      }
      if (this.load > 0.01) return;
      this.load = 0;
    }
    if (this.batch < 1) return;
    const sum = Math.round(this.batch);
    this.batch = 0;
    war.commanders[hero.side].note(sum, 'Stolen by you', 'hero', this.at, war.placeOf(this.at));
    war.teach(hero, Math.round(sum * SIPHON.xp), this.at);
    war.pay(hero, Math.round(sum * SIPHON.pay), this.at);
    if (this.mine) soundManager.playPickup();
  }

  lose() {
    this.load = this.batch = this.strike = this.hero.slip = 0;
    this.from = null;
    this.unloading = false;
  }

  status(): string | null {
    const { hero, from, load, hold, strike } = this;
    const held = `${Math.floor(load)} of ${hold}`;
    if (from) return `Taking crystal from the ${this.war.describe(from)}: ${held}${hero.slip > 0 ? ', unseen' : ''}`;
    if (hero.slip > 0) return `Nobody sees you for ${Math.ceil(hero.slip)} s. Get behind a target`;
    if (strike > 0) return `Strike now: ${pc(SLIP.more[hero.ranks.special] * SLIP.behind)} more damage from behind, ${Math.ceil(strike)} s`;
    if (this.unloading) return `Unloading: ${Math.ceil(load)} left`;
    if (this.full) return `The hold is full: ${held}. Bring it to one of your refineries`;
    return load >= 1 ? `${held} stolen crystal in the hold` : null;
  }
  button(): TrickButton {
    return { key: `E, ${Math.floor(this.load)} of ${this.hold}`, active: !!this.from, dim: !this.from && (this.full || !this.source()), charge: this.load / this.hold, fill: 'bg-[#1f6a72]' };
  }
  hint(): string | null {
    if (this.brought) return null;
    return this.load > 0 ? 'Bring the crystal to one of your refineries or your base. It unloads by itself.' : 'E steals crystal from an enemy miner or refinery. Slip with Q first, and nobody sees you do it.';
  }
  tally(): [string, number] {
    return ['Crystal stolen by the hero', this.brought];
  }
}
