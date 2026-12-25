/** What the engine and the shield of the player's ship do in a fight, see modules.ts. */
import { soundManager } from '../../audio/soundManager';
import type { ShieldArcKey, ShipEntity } from '../../types';
import { RECHARGE, rechargeOf, SIDES } from '../shieldRecharge';
import { ShipFlightController } from '../ShipFlightController';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import type { HuntingZoneController } from './HuntingZoneController';
import type { Fit } from './modules';

export interface Fire {
  x: number;
  z: number;
  age: number;
}

/** Metres between two fires of a wake. */
const APART = 5;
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

  constructor(private readonly zone: HuntingZoneController, public fit: Fit) {}

  /** The side that throws hits back now. */
  get mirrored(): ShieldArcKey | null {
    return this.fit.shield.mirror ? this.zone.player.ship.recharge?.to ?? null : null;
  }

  update(dt: number, engine: SpaceCombatEngine) {
    const { ship } = this.zone.player;
    rechargeOf(ship).stream = RECHARGE.stream * this.rechargeShare(ship);
    this.returned.splice(0).forEach(({ mob, damage }) => !mob.isDestroyed && this.zone.hurt(engine, mob, damage, true));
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
    if (typeof recharge === 'number') return recharge;
    return recharge.rest + (recharge.full - recharge.rest) * Math.min(1, Math.abs(ship.speed) / ship.shipClass.maxSpeed);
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
