/**
 * What E and Q do on the ships that only this war has. Each of them has a file of its own: magpie.ts, harrow.ts, rampart.ts and aegis.ts.
 * Everything here works for heroes of both sides.
 */
import { soundManager } from '../../audio/soundManager';
import type { ShieldArcKey, ShipEntity } from '../../types';
import type { ZoneShip } from '../zone/zoneData';
import { gap, type Spot } from './craft';
import type { Hero } from './heroes';
import type { WarController } from './WarController';
import type { Side } from './warData';

export interface WarShip extends ZoneShip {
  /** How strong each side of the shield is compared to `shield`, 1 if left out. */
  sides?: Record<ShieldArcKey, number>;
  /** Seconds until E is ready again, for ships with tricks. */
  wait?: number;
  /** Only weapons: nothing on E, Q and F and no passive, so its levels give no points and nobody but the player flies it. */
  plain?: true;
}

/** How much sooner an ability is ready, by its rank. */
export const RANK_WAIT = [0, 1, 0.88, 0.77, 0.67];

/** How the button of E looks right now. */
export interface TrickButton { key: string; active?: boolean; dim?: boolean; charge?: number; fill?: string }

export abstract class Tricks {
  /** Seconds until each is ready. */
  skillLeft = 0;
  specialLeft = 0;
  private owed = 0;

  constructor(protected readonly war: WarController, protected readonly hero: Hero) {}

  get skillTotal(): number {
    return (this.hero.setup.wait ?? 0) * (1 - this.hero.effects.cool) * RANK_WAIT[this.hero.ranks.skill];
  }
  get specialTotal(): number {
    return this.hero.setup.special.cooldown * (1 - this.hero.effects.cool) * RANK_WAIT[this.hero.ranks.special];
  }
  protected get ship(): ShipEntity {
    return this.hero.ship;
  }
  protected get at(): Spot {
    return this.hero.ship.position;
  }
  protected get mine(): boolean {
    return this.hero === this.war.player;
  }

  /** E and Q. They say whether anything happened. */
  abstract skill(): boolean;
  abstract special(): boolean;
  protected abstract update(dt: number): void;
  /** The ship is gone. */
  abstract lose(): void;
  /** What it is doing, for the line above the guns. */
  abstract status(): string | null;
  abstract button(): TrickButton;
  /** What a new pilot should know, until they have done it once. */
  abstract hint(): string | null;
  /** For the end of the war. */
  abstract tally(): [string, number];
  /** What a hit on this ship is multiplied by. It is called for every hit, just before it lands. */
  power(_target: ShipEntity): number {
    return 1;
  }

  /** Something blows up. For ships that have drones out there. */
  blast(_at: Spot, _wide: number, _damage: number) {}

  step(dt: number) {
    this.skillLeft = Math.max(0, this.skillLeft - dt);
    this.specialLeft = Math.max(0, this.specialLeft - dt);
    this.update(dt);
  }

  /** What a button says, for the player only. */
  protected say(text: string, bad = true): false {
    if (this.mine) {
      this.war.say(this.at, text, 'note');
      if (bad) soundManager.playAlertBeep();
    }
    return false;
  }
  /** Pay for help that comes in small amounts, so it is collected first. */
  protected reap(points: number, xp: number, credits: number) {
    this.owed += points;
    if (this.owed < 250) return;
    this.war.teach(this.hero, Math.round(this.owed * xp), this.at);
    this.war.pay(this.hero, Math.round(this.owed * credits), this.at);
    this.owed = 0;
  }
}

/** The station that takes crystal from here: a refinery, or the command station. */
export const dockNear = (war: WarController, side: Side, at: Spot, reach: number): ShipEntity | undefined =>
  war.crafts[side].find((s) => (s.craft!.kind === 'refinery' || s.craft!.kind === 'command') && s.craft!.built >= 1 && gap(s.position, at) < s.craft!.def.room + reach);
