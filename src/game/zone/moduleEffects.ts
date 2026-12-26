/** What is in the slots of the player's ship, and what it does in a fight, see modules.ts. */
import { soundManager } from '../../audio/soundManager';
import type { ShieldArcKey, ShipEntity, Weapon } from '../../types';
import { RECHARGE, rechargeOf, SIDES } from '../shieldRecharge';
import { ShipFlightController } from '../ShipFlightController';
import { isGun } from '../shipGuns';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import type { HuntingZoneController } from './HuntingZoneController';
import type { Fit, Growth } from './modules';
import { isDown, PARTS } from './parts';

export interface Fire {
  x: number;
  z: number;
  age: number;
}

/** Metres between two fires of a wake. */
const APART = 5;
const grown = ({ from, to, time }: Growth, since: number) => from + (to - from) * Math.min(1, since / time);
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export class ModuleEffects {
  /** The burning wake of an Ember drive, the oldest first. */
  fires: Fire[] = [];
  private tick = 0;
  private blastWait = 0;
  /** Which sides had something left a moment ago. */
  private readonly held: Partial<Record<ShieldArcKey, boolean>> = {};
  private serial = 0;
  /** Hits that go back to who fired them. They wait for the next step, so that nobody is destroyed in the middle of its own attack. */
  private returned: { mob: ShipEntity; damage: number }[] = [];
  /** Seconds that each gun has been ready and was not fired. */
  private readonly rested = new Map<string, number>();
  /** The enemy that a Grudge coil is after, and since when. */
  private grudge: { id: string; since: number } | null = null;
  /** Enemies that did not see the ship coming, and until when that counts. */
  private readonly unaware = new Map<string, number>();
  /** The Phoenix weave: used up in this fight, and about to burst. */
  private risen = false;
  private bursts = false;

  constructor(private readonly zone: HuntingZoneController, public fit: Fit) {}

  /** The side that throws hits back now. */
  get mirrored(): ShieldArcKey | null {
    return this.fit.shield.mirror ? this.zone.player.ship.recharge?.to ?? null : null;
  }

  update(dt: number, engine: SpaceCombatEngine) {
    const { ship } = this.zone.player;
    Object.assign(rechargeOf(ship), { stream: RECHARGE.stream * this.rechargeShare(ship), picks: !!this.fit.shield.mirror });
    this.returned.splice(0).forEach(({ mob, damage }) => !mob.isDestroyed && this.zone.hurt(engine, mob, damage, true));
    ship.weapons.filter(isGun).forEach(({ id, currentCooldown }) => this.rested.set(id, currentCooldown > 0 ? 0 : (this.rested.get(id) ?? 0) + dt));
    this.mend(dt, engine, ship);
    this.burn(dt, engine, ship);
    this.blastWait = Math.max(0, this.blastWait - dt);
    const { blast } = this.fit.shield;
    SIDES.forEach((side) => {
      // A side that just broke has a trace of recharge in it already, so it does not have to be quite empty
      const holds = ship.shields[side].current > ship.shields[side].max * 0.01;
      if (blast && !ship.isDestroyed && !holds && this.held[side] && !this.blastWait) this.explode(engine, ship);
      this.held[side] = holds;
    });
  }

  private rechargeShare(ship: ShipEntity): number {
    const { recharge = 1 } = this.fit.shield;
    if (this.mirrored) return 0;
    const share = typeof recharge === 'number' ? recharge : recharge.rest + (recharge.full - recharge.rest) * Math.min(1, Math.abs(ship.speed) / ship.shipClass.maxSpeed);
    return share * (this.fit.weave.slower ?? 1);
  }

  // ---------------------------------------------------------------- The coil

  /** The player hits an enemy: factor for the damage. `aimed` is false for whoever only stands too close to the target. */
  power(mob: ShipEntity, aimed: boolean): number {
    const { grudge } = this.fit.coil;
    const { hidden } = this.fit.weave;
    if (grudge && aimed && this.grudge?.id !== mob.id) this.grudge = { id: mob.id, since: this.zone.time };
    if (hidden && aimed && mob.mob!.mode === 'idle') {
      this.unaware.set(mob.id, this.zone.time + hidden.time);
      this.zone.say({ ...mob.position, y: 4 }, 'Caught unaware', 'crit', '#8fe9ff');
    }
    return this.steady(mob) * (hidden && this.zone.time < (this.unaware.get(mob.id) ?? 0) ? hidden.more : 1);
  }

  /** What the coil makes of a hit on this enemy now, without what is different from gun to gun or from shield to hull. */
  private steady(mob?: ShipEntity): number {
    const { grudge, wrecks, spite, frenzy } = this.fit.coil;
    if (grudge) return grown(grudge, mob && this.grudge?.id === mob.id ? this.zone.time - this.grudge.since : 0);
    if (wrecks) return mob && this.wrecked(mob) ? wrecks.more : wrecks.less;
    if (spite) return this.sore ? spite.more : spite.less;
    return frenzy?.less ?? 1;
  }

  private wrecked = (mob: ShipEntity) => PARTS.some((part) => isDown(mob, part));

  /** One of the four sides of the ship is weak enough for a Spite coil. */
  private get sore() {
    const { shields } = this.zone.player.ship;
    return SIDES.some((side) => shields[side].current < shields[side].max * (this.fit.coil.spite?.below ?? 0));
  }

  /** A gun fires: factor for how long it has waited. */
  loaded({ id }: Weapon): number {
    const { waits } = this.fit.coil;
    return waits ? grown(waits, this.rested.get(id) ?? 0) : 1;
  }

  /** This is the moment that the coil or the weave is made for. */
  ripe(weapon: Weapon, mob: ShipEntity): boolean {
    const { waits, wrecks, spite } = this.fit.coil;
    return !!(waits && (this.rested.get(weapon.id) ?? 0) >= waits.time) || (!!wrecks && this.wrecked(mob)) || (!!spite && this.sore)
      || (!!this.fit.weave.hidden && mob.mob!.mode === 'idle');
  }

  /** For the display: how much more or less damage the coil does at the moment, if that changes. For a Patient coil it is the gun that waited longest. */
  coilNow(): number | null {
    const { coil } = this.fit;
    const { ship } = this.zone.player;
    if (coil.waits) return grown(coil.waits, Math.max(0, ...ship.weapons.filter(isGun).map(({ id }) => this.rested.get(id) ?? 0))) - 1;
    return coil.grudge || coil.wrecks || coil.spite ? this.steady(this.zone.mobById(ship.targetId)) - 1 : null;
  }

  /** The player destroyed an enemy. */
  killed() {
    const { ship } = this.zone.player;
    if (!this.fit.coil.frenzy) return;
    const waiting = ship.weapons.filter((w) => isGun(w) && w.currentCooldown > 0);
    waiting.forEach((w) => (w.currentCooldown = 0));
    if (waiting.length) this.zone.say({ ...ship.position, y: 5 }, 'Guns ready', 'note', '#ffd76a');
  }

  // ---------------------------------------------------------------- The weave

  /** Factor for the damage of a hit that the ship is about to take. `marked` ones were announced. */
  takes(marked: boolean): number {
    const { braced } = this.fit.weave;
    return braced ? (marked ? braced.marked : braced.others) : 1;
  }

  private mend(dt: number, engine: SpaceCombatEngine, ship: ShipEntity) {
    const { mends, rise } = this.fit.weave;
    const { calm } = this.zone.player;
    if (mends && !calm && !ship.isDestroyed) ship.hull = Math.min(ship.maxHull, ship.hull + ship.maxHull * mends * dt);
    // In the step right after the hit the ship does not count as fighting yet
    if (calm && !this.bursts) this.risen = false;
    if (!this.bursts || !rise) return;
    this.bursts = false;
    engine.emitEffect({ kind: 'strike', shape: 'circle', position: { ...ship.position, y: 0 }, angle: 0, length: rise.wide, width: rise.wide, color: '#ffa24d' });
    engine.emitEffect({ kind: 'explosion', size: 4, position: { ...ship.position } });
    this.fighting(rise.wide).forEach((mob) => this.zone.hurt(engine, mob, rise.damage));
  }

  /** The ship is about to be lost. Returns true if its weave saves it. The burst comes a step later, outside the attack that did this. */
  rises(): boolean {
    const { ship } = this.zone.player;
    const { rise } = this.fit.weave;
    if (!rise || this.risen) return false;
    this.risen = this.bursts = true;
    ship.hull = ship.maxHull * rise.hull;
    soundManager.playFaceBreak();
    this.zone.say({ ...ship.position, y: 5 }, 'Phoenix!', 'crit', '#ffb347');
    return true;
  }

  private explode(engine: SpaceCombatEngine, ship: ShipEntity) {
    const { damage, wide, rest } = this.fit.shield.blast!;
    this.blastWait = rest;
    engine.emitEffect({ kind: 'strike', shape: 'circle', position: { ...ship.position, y: 0 }, angle: 0, length: wide, width: wide, color: '#8fd8ff' });
    engine.emitEffect({ kind: 'bloom', position: { ...ship.position }, color: '#8fd8ff', size: 7 });
    soundManager.playFaceBreak();
    this.zone.say({ ...ship.position, y: 4 }, 'Shield blast!', 'crit', '#8fe9ff');
    this.fighting(wide).forEach((mob) => this.zone.hurt(engine, mob, damage));
  }

  /** Whoever is in the fight already. Nothing here starts one with a herd that only grazes. */
  private fighting(within: number, at: { x: number; z: number } = this.zone.player.ship.position) {
    return this.zone.mobsIn(at, within).filter((m) => m.mob!.mode === 'fight');
  }

  /** The wake: it grows while the boost pushes, and everything that flies through it burns. */
  private burn(dt: number, engine: SpaceCombatEngine, ship: ShipEntity) {
    const { wake } = this.fit.engine;
    if (!wake) return void (this.fires = []);
    this.fires.forEach((fire) => (fire.age += dt));
    this.fires = this.fires.filter((fire) => fire.age < wake.time);
    const { x, z } = ship.position;
    const last = this.fires[this.fires.length - 1];
    if (ShipFlightController.getFlightState(ship).boost > 0 && !ship.isDestroyed && (!last || gap(last, ship.position) >= APART)) this.fires.push({ x, z, age: 0 });
    this.tick -= dt;
    if (this.tick > 0 || !this.fires.length) return;
    this.tick = wake.tick;
    this.fighting(150).filter((mob) => this.fires.some((fire) => gap(fire, mob.position) < wake.wide)).forEach((mob) => this.zone.hurt(engine, mob, wake.damage));
  }

  /** The player is about to take a hit. */
  struck(engine: SpaceCombatEngine, from: ShipEntity, raw: number) {
    const mob = this.zone.mobById(from.id);
    const { ship } = this.zone.player;
    const side = SpaceCombatEngine.calculateShieldArcHit(ship.position, ship.rotation.y, from.position);
    if (!mob || mob.isDestroyed || this.mirrored !== side || ship.shields[side].current <= 0) return;
    engine.beamEffects.push({
      id: `mirror_${++this.serial}`, targetId: mob.id, sourcePos: { ...ship.position }, targetPos: { ...mob.position },
      color: '#dff3ff', thickness: 0.7, duration: 0.35, maxDuration: 0.35, style: 'siphon',
    });
    this.returned.push({ mob, damage: raw * this.fit.shield.mirror! });
  }
}
