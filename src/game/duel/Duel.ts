/** Two equal cruisers and nobody else. The engine does the flying and shooting, this keeps the rules, the enemy captain and the score. */
import type { Projectile, ShieldArcKey, ShipEntity } from '../../types';
import { soundManager } from '../../audio/soundManager';
import { FIRE_HINT } from '../gunnery';
import { bears } from '../shipGuns';
import { rechargeOf } from '../shieldRecharge';
import { ShipFlightController } from '../ShipFlightController';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import { bearingTo, Captain, sideAt } from './captain';
import { CRUISER, INTERCEPT, Loadout, LOADOUTS, LoadoutId, OPEN, Skill, SKILLS, SkillId, STREAM } from './duelData';

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
export const SIDE_NAME: Record<ShieldArcKey, string> = { front: 'front', port: 'left side', back: 'back', starboard: 'right side' };
const START = 62; // metres from the middle

export interface Tally {
  /** Damage by side, of shield and hull together. */
  taken: Record<ShieldArcKey, number>;
  hull: number;
  dealt: number;
  fired: number;
  /** Torpedoes that hit bare hull, that a shield caught, and that were shot down by the other ship. */
  struck: number;
  caught: number;
  stopped: number;
  /** Seconds in which a main gun reaches the enemy, and in which one is ready as well and waits for the key. */
  reach: number;
  held: number;
}

export interface Fighter {
  ship: ShipEntity;
  loadout: Loadout;
  /** Seconds until the next interception. */
  wait: number;
  /** Seconds that the torpedo has been ready, for the computer. */
  ready: number;
  tally: Tally;
}

const arcs = (max: number) => ({ front: { current: max, max }, starboard: { current: max, max }, back: { current: max, max }, port: { current: max, max } });

function cruiser(id: string, name: string, loadout: Loadout, mine: boolean): Fighter {
  const colors: Record<string, string> = { '#38bdf8': '#ff5a4f', '#f97316': '#ff3d7a', '#eab308': '#ff7a3c' };
  const z = mine ? -START : START;
  const x = mine ? -14 : 14;
  return {
    loadout, wait: 0, ready: 0,
    tally: { taken: { front: 0, port: 0, back: 0, starboard: 0 }, hull: 0, dealt: 0, fired: 0, struck: 0, caught: 0, stopped: 0, reach: 0, held: 0 },
    ship: {
      id, name, isPlayer: mine, team: mine ? 'alpha' : 'beta', faction: mine ? 'federation' : 'klingon', shipClass: { ...CRUISER },
      position: { x, y: 0, z }, rotation: { x: 0, y: mine ? 0 : Math.PI, z: 0 }, speed: 5, targetSpeed: 5,
      hull: CRUISER.maxHull, maxHull: CRUISER.maxHull, shields: arcs(CRUISER.maxShieldPerArc),
      subsystems: { weapons: 100, shields: 100, engines: 100, auxiliary: 100 },
      // Weapons and shields at exactly their listed values
      power: { weapons: 400 / 9, shields: 0, engines: 100 / 3, auxiliary: 100 / 3 }, powerPreset: 'balanced', evenPower: true,
      weapons: loadout.weapons.map((w) => ({ ...w, guided: w.guided && { ...w.guided }, color: mine ? w.color : colors[w.color] ?? w.color })),
      abilities: [], targetId: null, targetedSubsystem: null, isDestroyed: false,
    },
  };
}

export class Duel {
  readonly engine: SpaceCombatEngine;
  readonly me: Fighter;
  readonly foe: Fighter;
  time = 0;
  result: 'won' | 'lost' | null = null;
  /** Seconds since every gun of the player could fire. */
  private partial = 0;
  /** The victory is in the player's record. */
  counted = false;
  private readonly captains: Captain[];

  /** `pilot` lets the computer fly your ship too, for scripts/duel-sim.ts. */
  constructor(loadout: LoadoutId, enemy: LoadoutId, readonly skill: SkillId, pilot?: Skill) {
    this.me = cruiser('player_ship', 'Resolute', LOADOUTS[loadout], true);
    this.foe = cruiser('duel_enemy', 'Harrow', LOADOUTS[enemy], false);
    this.engine = new SpaceCombatEngine(this.me.ship, [this.foe.ship]);
    this.me.ship.targetId = this.foe.ship.id;
    this.foe.ship.targetId = this.me.ship.id;
    // A few rocks around the arena, to see how fast you go and to hide behind
    this.engine.asteroids.forEach((rock, i) => {
      const angle = (i * Math.PI * 2) / 3 + 0.9;
      Object.assign(rock.position, { x: Math.sin(angle) * 88, z: Math.cos(angle) * 88 });
    });
    this.engine.duel = this;
    [this.me, this.foe].forEach((f) => (rechargeOf(f.ship).stream = STREAM));
    this.captains = [new Captain(this.foe, SKILLS[skill]), ...(pilot ? [new Captain(this.me, pilot)] : [])];
  }

  other = (f: Fighter) => (f === this.me ? this.foe : this.me);
  private of = (ship: ShipEntity) => (ship === this.me.ship ? this.me : this.foe);

  update(dt: number) {
    if (this.result) return;
    this.time += dt;
    this.captains.forEach((captain) => captain.update(dt, this));
    const guns = this.me.ship.weapons.filter((w) => !w.isTorpedo);
    this.partial = guns.every((w) => bears(this.me.ship, this.foe.ship, w)) ? 0 : this.partial + dt;
    [this.me, this.foe].forEach((f) => {
      f.wait = Math.max(0, f.wait - dt);
      const target = this.other(f).ship;
      if (f.ship.weapons.some((w) => !w.isTorpedo && bears(f.ship, target, w))) f.tally.reach += dt;
      if (this.readyGuns(f).length) f.tally.held += dt;
    });
    if (this.me.ship.isDestroyed || this.foe.ship.isDestroyed) this.result = this.me.ship.isDestroyed ? 'lost' : 'won';
  }

  // ---------------------------------------------------------------- Weapons

  /** Beams and cannons that would hit now. The player fires them with fireGuns in gunnery.ts. */
  readyGuns(f: Fighter): number[] {
    const target = this.other(f).ship;
    return f.ship.weapons.flatMap((w, i) => (!w.isTorpedo && w.currentCooldown <= 0 && bears(f.ship, target, w) ? [i] : []));
  }

  fire(f: Fighter) {
    this.readyGuns(f).forEach((i) => this.engine.fireWeapon(f.ship, i, this.other(f).ship));
  }

  launch(f: Fighter): boolean {
    const i = f.ship.weapons.findIndex((w) => w.isTorpedo);
    const target = this.other(f).ship;
    if (!bears(f.ship, target, f.ship.weapons[i]) || !this.engine.fireWeapon(f.ship, i, target)) return false;
    f.tally.fired++;
    f.ready = 0;
    return true;
  }

  /** The torpedo that arrives next, when it does, and which side it will hit. */
  threat({ ship }: Fighter): { shot: Projectile; left: number; side: ShieldArcKey } | null {
    let next: { shot: Projectile; left: number; side: ShieldArcKey } | null = null;
    this.engine.projectiles.forEach((shot) => {
      if (!shot.isTorpedo || shot.ownerId === ship.id) return;
      const { linearVelocity: v } = ShipFlightController.getFlightState(ship);
      const x = ship.position.x - shot.position.x;
      const z = ship.position.z - shot.position.z;
      const far = Math.hypot(x, z) || 1;
      const closing = ((shot.velocity.x - v.x) * x + (shot.velocity.z - v.z) * z) / far;
      if (closing < 1) return; // past, or too slow to catch up
      const left = Math.max(0, far - 5) / closing;
      if (left < shot.lifetime && (!next || left < next.left)) next = { shot, left, side: sideAt(wrap(bearingTo(ship, shot) - ship.rotation.y)) };
    });
    return next;
  }

  /** The torpedo that a beam could shoot down now, and the weapon for it. */
  canIntercept(f: Fighter): { shot: Projectile; i: number } | null {
    const threat = this.threat(f);
    if (f.wait > 0 || !threat) return null;
    const { shot } = threat;
    const { ship } = f;
    if (Math.hypot(shot.position.x - ship.position.x, shot.position.z - ship.position.z) > INTERCEPT.reach) return null;
    const i = ship.weapons.findIndex((w) => !w.isTorpedo && !w.isPulse && bears(ship, { position: shot.position }, w));
    return i < 0 ? null : { shot, i };
  }

  /** Shoots down the nearest torpedo with a beam, which then has to reload. */
  intercept(f: Fighter): boolean {
    const found = this.canIntercept(f);
    if (!found) {
      if (f === this.me && f.wait <= 0) this.engine.addLog(this.threat(f) ? 'No beam reaches the torpedo from here.' : 'There is no torpedo to shoot down.', 'system');
      return false;
    }
    const { shot, i } = found;
    const { ship } = f;
    const gun = ship.weapons[i];
    gun.currentCooldown = gun.cooldown;
    f.wait = INTERCEPT.cooldown;
    this.other(f).tally.stopped++;
    const { engine } = this;
    engine.projectiles.splice(engine.projectiles.indexOf(shot), 1);
    engine.beamEffects.push({
      id: `intercept_${this.time}`, shooterId: ship.id, weaponIndex: i, firingArc: gun.firingArc,
      sourcePos: SpaceCombatEngine.getWeaponHardpointPosition(ship, gun, i, shot.position), targetPos: { ...shot.position },
      color: gun.color, thickness: 1.2, duration: 0.7, maxDuration: 0.7, style: 'phaser',
    });
    engine.emitEffect({ kind: 'bloom', position: { ...shot.position }, color: '#ffd27a', size: 5 });
    soundManager.playPhaserBeam(gun.color);
    engine.addLog(f === this.me ? 'You shot the torpedo down.' : `${ship.name} shot your torpedo down.`, 'ability');
    return true;
  }

  /** Called by the engine after every hit. */
  onHit(shooter: ShipEntity, target: ShipEntity, side: ShieldArcKey, shield: number, hull: number, torpedo: boolean) {
    const victim = this.of(target);
    victim.tally.taken[side] += shield + hull;
    victim.tally.hull += hull;
    const { tally } = this.of(shooter);
    tally.dealt += shield + hull;
    if (torpedo) tally[hull > 60 ? 'struck' : 'caught']++;
  }

  // ---------------------------------------------------------------- What to tell the player

  /** Where the other ship is, in degrees clockwise from the nose of `f`. */
  toward = (f: Fighter) => (-wrap(bearingTo(f.ship, this.other(f).ship) - f.ship.rotation.y) * 180) / Math.PI;
  share = (ship: ShipEntity, side: ShieldArcKey) => ship.shields[side].current / ship.shields[side].max;
  /** The side of `f` that the other ship shoots at. */
  shown = (f: Fighter) => sideAt(wrap(bearingTo(f.ship, this.other(f).ship) - f.ship.rotation.y));

  advice(): { text: string; color: string; urgent?: boolean; left?: number } | null {
    const { me, foe } = this;
    if (this.result) return null;
    const [warn, good, calm] = ['#ff9a8a', '#ffe08a', '#b9d6e3'];
    const threat = this.threat(me);
    if (threat && threat.left < 7) {
      const { side, left } = threat;
      if (this.share(me.ship, side) < 0.3) return { text: `Torpedo at your open ${SIDE_NAME[side]}: ${me.wait > 0 ? 'turn away' : 'shoot it down (Q) or turn'}`, color: warn, urgent: true, left };
      return { text: `Torpedo coming, your ${SIDE_NAME[side]} can take it`, color: calm, left };
    }
    const mine = this.shown(me);
    const theirs = this.shown(foe);
    const torpedo = me.ship.weapons.find((w) => w.isTorpedo)!;
    if (this.share(foe.ship, theirs) < OPEN && torpedo.currentCooldown < 2) {
      return bears(me.ship, foe.ship, torpedo)
        ? { text: `Their ${SIDE_NAME[theirs]} is open: torpedo (E)`, color: good, urgent: true }
        : { text: `Their ${SIDE_NAME[theirs]} is open. Bring your nose round for a torpedo`, color: good };
    }
    if (this.share(me.ship, mine) < 0.3) {
      const fresh = (Object.keys(SIDE_NAME) as ShieldArcKey[]).reduce((a, b) => (this.share(me.ship, b) > this.share(me.ship, a) ? b : a));
      if (this.share(me.ship, fresh) > 0.5) return { text: `Your ${SIDE_NAME[mine]} is nearly gone. Show them your ${SIDE_NAME[fresh]}`, color: warn };
    }
    const cannon = foe.ship.weapons.find((w) => w.isPulse);
    if (cannon && this.share(me.ship, mine) < 0.6 && bears(foe.ship, me.ship, cannon)) return { text: `Their cannons are wearing down your ${SIDE_NAME[mine]}. Fly out of the red zone`, color: warn };
    // The basics, while there is nothing more important
    if (this.engine.trigger.unsure) return { text: FIRE_HINT, color: good };
    const far = Math.hypot(foe.ship.position.x - me.ship.position.x, foe.ship.position.z - me.ship.position.z);
    if (this.time < 6) return { text: me.loadout.tips[0], color: calm };
    if (far > me.loadout.distance + 28) return { text: 'Too far away. Speed up and close in', color: calm };
    if (me.loadout.id === 'broadside' && this.partial > 4) return { text: 'Turn your left or right side to them, then both beams reach', color: calm };
    if (me.loadout.id === 'cannons' && this.partial > 4 && this.share(me.ship, mine) > 0.6 && !bears(me.ship, foe.ship, me.ship.weapons[0])) return { text: 'Bring them in front of your cannons', color: calm };
    return null;
  }

  /** Why it ended like this, the biggest reasons first. */
  review(): string[] {
    const { me, foe, time } = this;
    const lines: string[] = [];
    const total = Object.values(me.tally.taken).reduce((a, b) => a + b, 0) || 1;
    const [worst, most] = (Object.entries(me.tally.taken) as [ShieldArcKey, number][]).reduce((a, b) => (b[1] > a[1] ? b : a));
    const reach = me.tally.reach / Math.max(1, time);
    const theirs = foe.tally.reach / Math.max(1, time);
    const times = (n: number) => (n === 1 ? 'One torpedo' : `${n} torpedoes`);
    if (most / total > 0.45) lines.push(`Your ${SIDE_NAME[worst]} took ${Math.round((100 * most) / total)}% of all damage. ${this.result === 'won' ? 'A sharper captain would have used that' : 'Turn another side to them sooner'}.`);
    else lines.push('You spread the damage well over your shield sides.');
    if (foe.tally.struck) lines.push(`${times(foe.tally.struck)} hit your bare hull.`);
    if (me.tally.struck) lines.push(`${times(me.tally.struck)} of yours hit bare hull.`);
    else if (me.tally.fired) lines.push('Your torpedoes only hit shields. Wait until the side facing you is open.');
    else lines.push('You never fired a torpedo. They do the most damage to an open side.');
    if (me.tally.held > 0.15 * time) lines.push(`Your guns were ready and on target for ${Math.round(me.tally.held)} s without a shot. Space fires both.`);
    if (reach < theirs - 0.12) lines.push(`Your guns reached them ${Math.round(reach * 100)}% of the time, theirs reached you ${Math.round(theirs * 100)}%.`);
    return lines.slice(0, 3);
  }
}
