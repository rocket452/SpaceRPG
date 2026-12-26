/** Rules of the open hunting map: camps of common mobs, levels, loot, contracts and the captains who share it. */
import { soundManager } from '../../audio/soundManager';
import type { Asteroid, ShieldArcKey, ShipEntity, Weapon } from '../../types';
import { around, steerTo } from '../helm';
import { AimedGun, aimGuns, FIRE_HINT } from '../gunnery';
import { isGun, isHeal, whyNoGun } from '../shipGuns';
import { AsteroidObject } from '../Asteroid';
import { DirectionalShieldSystem } from '../DirectionalShieldSystem';
import { ShipCollisionHandler } from '../ShipCollisionHandler';
import { ShipFlightController } from '../ShipFlightController';
import { ShipModelBuilder } from '../shipModelBuilder';
import { SIDES } from '../shieldRecharge';
import { SpaceCombatEngine } from '../spaceCombatEngine';
import {
  Area, AREAS, Camp, CAMPS, CAPTAINS, MOBS, MobKind, xpToNext, ZoneShip, zoneShipFor, ZONE_TUNING as T,
} from './zoneData';
import { contractDef, contractXp, refillContracts, ZoneProgress } from './zoneProgress';
import { burstBell, flyBell } from './bells';
import { flyMender, unlink } from './menders';
import { contact, Pack } from './packs';
import { outfit, rollWeapon, shipIn, SPARE, take } from './arsenal';
import { type Make, makeOf, WHEN } from './makes';
import { isDown, isGap, knockOut, nearestGap, Part, PARTS, PART_NAMES, PART_TUNING, POINTS, runParts, wholeParts } from './parts';
import { AGAINST, DISABLES, shipOf, type YardWeapon } from './shipyard';
import { offers, SHOP } from './shop';
import { Trial, TRIAL, trialCamp } from './trial';
import { ModuleEffects } from './moduleEffects';
import { fitFrom, fitOf, missing, type Module, MODULES, owns, rollModule, wanting } from './modules';
import { buildMob, classOf, buildPilotShip, damageAt, defenceAt, MobState, setMobLevel, strengthen } from './zoneShips';

type Spot = { x: number; z: number };
/** Of everything that has to do with the slots. */
const PART_COLOR = '#8fe9ff';

/** A ship flown by the player or by the computer on the same side. */
export interface Pilot {
  ship: ShipEntity;
  setup: ZoneShip;
  level: number;
  /** Damage multiplier from the level. */
  damage: number;
  speed: number;
  /** Means to fight its target. The guns of captains then fire by themselves, those of the player never do. */
  attacking: boolean;
  lastHit: number;
  calm: boolean;
  safe: boolean;
  gone: number;
  /** The drive for long courses: how long it has wound up, and how fast it goes. */
  jump: { wound: number; running: boolean; pace: number };
  /** Seconds that parts of this ship are still knocked out. */
  hurt: Record<Part, number>;
  captain?: { camps: string[]; camp: Camp | null; rest: number; retreat: boolean; side: 1 | -1 };
}

export interface LootPod {
  id: string;
  x: number;
  y: number;
  z: number;
  age: number;
  color: string;
  credits: number;
  material?: MobKind;
  /** Something for the slots of the ship. */
  part?: Module;
  weapon?: YardWeapon;
  pulled: boolean;
}

export type FloatKind = 'hit' | 'crit' | 'hurt' | 'heal' | 'xp' | 'loot' | 'note';
/** Short text that rises from a spot in the world. The view empties the list. */
export interface FloatText {
  x: number;
  y: number;
  z: number;
  text: string;
  kind: FloatKind;
  color?: string;
}

export interface ChatLine {
  id: number;
  kind: 'loot' | 'xp' | 'chat' | 'system' | 'contract';
  who?: string;
  text: string;
  color?: string;
}

export interface Banner {
  id: number;
  title: string;
  detail: string;
  color: string;
  until: number;
}

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const roll = (low: number, high: number) => low + Math.random() * (high - low);
const pick = <V,>(list: V[]) => list[Math.floor(Math.random() * list.length)];

/** Plasma is made for shield generators, this brings it down to the size of a mob. */
const PLASMA = 0.27;

/** What plasma does to a mob with shield sides, against what it does to the others. */
const PLASMA_ON = { shield: 0.5, hull: 0.75 };

const SMALL_TALK = [
  'The Shoals are pretty this time of day.',
  'Anyone else hear the rays singing?',
  'Fly through a mender’s line and your shields get the juice.',
  'Haulers can’t turn while they charge. Go around the back.',
  'My hold is full of silk again.',
  'Leave the marked lane and let the skiffs rush past, then shoot them.',
  'Get the Pack Leader and the rest go to pieces.',
  'Good hunting out there.',
  'Bells trail after you in a heap. Then one of them bursts.',
];

export const SIDE_NAMES = { front: 'front', port: 'left', starboard: 'right', back: 'back' };

/** How a mob's name is coloured for somebody of a level. */
export function threatColor(mobLevel: number, level: number): string {
  const over = mobLevel - level;
  if (over >= 3) return '#ff5d52';
  if (over >= 1) return '#ffb04a';
  if (over >= -1) return '#ffe27a';
  if (over >= -4) return '#7fe08a';
  return '#97a3b4';
}

const xpShare = (over: number) => (over >= 0 ? 1 + 0.08 * Math.min(over, 4) : [1, 0.9, 0.72, 0.5, 0.28][-over] ?? 0.1);

export class HuntingZoneController {
  readonly pilots: Pilot[] = [];
  readonly mobs: ShipEntity[] = [];
  readonly loot: LootPod[] = [];
  readonly floats: FloatText[] = [];
  readonly chat: ChatLine[] = [];
  banner: Banner | null = null;
  /** Advice about a mob the player meets for the first time. */
  hint: { title: string; text: string; until: number } | null = null;
  /** Tips that wait until this one was read. */
  private tips: { title: string; text: string; time: number }[] = [];
  chain = { count: 0, left: 0, total: 1 };
  area: Area | null = null;
  time = 0;
  /** Stands still while a menu is open. */
  paused = false;
  /** Goes up whenever something worth saving changed. */
  revision = 0;

  private readonly me: Pilot;
  readonly modules: ModuleEffects;
  private readonly byId = new Map<string, Pilot>();
  private tuned = new WeakSet<object>();
  private slow = 0;
  private serial = 0;
  private talkIn = 14;
  private readonly rocks: Asteroid[];
  private arrived = false;

  /** The camps of this map. The combat test has a single one in the middle of an empty arena. */
  readonly camps: Camp[];

  constructor(readonly progress: ZoneProgress, readonly trial: Trial | null = null) {
    this.camps = trial ? [trialCamp(trial)] : CAMPS;
    outfit(progress);
    const setup = trial?.build ? shipOf(trial.build) : shipIn(progress);
    this.me = this.addPilot(buildPilotShip('player_ship', 'You', setup, true), setup, progress.level);
    this.modules = new ModuleEffects(this, trial?.fit ? fitFrom(trial.fit) : fitOf(progress));
    this.equip(true);
    if (trial) this.place(this.me.ship, 0, -TRIAL.start, 0);
    else this.place(this.me.ship, 0, 46, 0.25);
    (trial ? [] : CAPTAINS).forEach((c, i) => {
      const own = zoneShipFor(c.classId);
      const pilot = this.addPilot(buildPilotShip(`captain_${i}`, c.name, own, false), own, c.level);
      pilot.captain = { camps: c.camps, camp: null, rest: 2 + i * 3, retreat: false, side: i % 2 ? 1 : -1 };
      const start = CAMPS.find((camp) => camp.id === c.camps[0])!;
      this.place(pilot.ship, start.x * 0.6, start.z * 0.6, Math.atan2(start.x, start.z));
    });
    this.camps.forEach((camp) =>
      camp.mobs.forEach((kind, i) => {
        const turn = (i / camp.mobs.length) * Math.PI * 2 + camp.x;
        const home = { x: camp.x + Math.cos(turn) * camp.spread * 0.7, z: camp.z + Math.sin(turn) * camp.spread * 0.7 };
        this.mobs.push(buildMob(`${camp.id}_${i}`, kind, camp, home));
      })
    );
    this.rocks = trial ? [] : layoutRocks();
  }

  get player(): Pilot {
    return this.me;
  }

  createEngine(): SpaceCombatEngine {
    const others = this.pilots.filter((p) => p !== this.me).map((p) => p.ship);
    const engine = new SpaceCombatEngine(this.me.ship, [...others, ...this.mobs]);
    // The engine adds power controllers, which would change the speeds and damage set for the zone
    [this.me.ship, ...engine.enemies].forEach((ship) => delete ship.powerController);
    engine.asteroids = this.rocks;
    engine.huntingZone = this;
    return engine;
  }

  // ---------------------------------------------------------------- What the player can do

  /** The guns of the player from left to right, as the keys 1, 2 and 3 fire them, and whom each would hit from here. */
  guns(): AimedGun[] {
    const { ship, safe } = this.me;
    const foes = this.foesOf(ship);
    const guns = aimGuns(ship, (weapon) => (safe ? undefined : this.markFor(this.me, weapon, foes, true)), (mark, weapon) => this.isOpen(mark, weapon));
    guns.forEach((g) => (g.held = !!g.weapon.disables && !!g.mark && this.shieldAt(g.mark) > 0));
    return guns;
  }

  /** What the player can knock parts out with. */
  get torpedoes(): Weapon[] {
    return this.me.ship.weapons.filter((w) => w.disables);
  }

  /** Weapons are changed between fights. */
  get canRefit() {
    return !this.trial && this.me.calm && !this.me.ship.isDestroyed;
  }

  /** The shop is at the outpost. */
  get canBuy() {
    return !this.trial && this.me.safe && !this.me.ship.isDestroyed;
  }

  /** Mounts what the inventory says now. */
  refit() {
    const { me } = this;
    const { ship } = me;
    me.setup = shipIn(this.progress);
    // What stays where it is does not cool down again
    const waits = new Map(ship.weapons.map((w) => [w.id, w.currentCooldown]));
    ship.weapons = [...ship.weapons.filter((w) => !isGun(w)), ...me.setup.fitted!.map((w) => ({ ...w, currentCooldown: waits.get(w.id) ?? 0 }))];
    ship.refits = (ship.refits ?? 0) + 1;
    this.revision++;
  }

  /** Puts the engine and the shield into the ship that the inventory says now. */
  refitModules() {
    this.modules.fit = fitOf(this.progress);
    this.equip(false);
    this.revision++;
  }

  /** Where the player is, seen from the bow of another ship: the side that a shot from here would hit. */
  sideTo(ship: ShipEntity): ShieldArcKey {
    return SpaceCombatEngine.calculateShieldArcHit(ship.position, ship.rotation.y, this.me.ship.position);
  }

  /** The closest gap in the shields of an enemy through which the player could knock out a part. */
  gapOf(ship: ShipEntity): ShieldArcKey | null {
    const { x, z } = this.me.ship.position;
    return nearestGap(ship, Math.atan2(x - ship.position.x, z - ship.position.z) - ship.rotation.y);
  }

  /**
   * Where a torpedo has to go to reach a side without a shield, measured from the middle of the enemy. Undefined if it is
   * on the right way already, or if no such side is near enough. It turns slowly, so this only helps a shot that was aimed well.
   */
  wayIn(ship: ShipEntity, from: Spot): Spot | undefined {
    if (!ship.mob?.def.sides) return undefined;
    const angle = wrap(Math.atan2(from.x - ship.position.x, from.z - ship.position.z) - ship.rotation.y);
    const [best] = SIDES.filter((side) => ship.shields[side].current <= 0)
      .map((side) => wrap(angle - POINTS[side])).sort((a, b) => Math.abs(a) - Math.abs(b));
    const most = 0.6; // a little inside the quarter that belongs to the side
    if (best === undefined || Math.abs(best) < most || Math.abs(best) > 1.6) return undefined;
    const into = ship.rotation.y + angle - best + Math.sign(best) * most;
    const out = ShipModelBuilder.getShieldRadius(ship.shipClass.modelType) * 1.1;
    return { x: Math.sin(into) * out, z: Math.cos(into) * out };
  }

  /** What a shot from here has to get through before it reaches the hull. */
  private shieldAt(ship: ShipEntity): number {
    return ship.mob!.def.sides ? ship.shields[this.sideTo(ship)].current : this.shieldOf(ship);
  }

  /** A hit from here does more than usual: it knocks out a part, finds burnt-out engines or the open back of a siege ship, or is what the weapon was made for. */
  private isOpen(ship: ShipEntity, weapon: Weapon): boolean {
    const { def, vent } = ship.mob!;
    if (this.pays(makeOf(weapon.make), this.me.ship, ship) || this.modules.ripe(weapon, ship)) return true;
    if (weapon.disables) return !!def.parts && this.shieldAt(ship) <= 0;
    if (!def.weak) return false;
    return def.siege ? SpaceCombatEngine.calculateShieldArcHit(ship.position, ship.rotation.y, this.me.ship.position) === 'back' : vent > 0;
  }

  /** Whether a weapon of this make gets its bonus for a hit now. */
  private pays(make: Make | undefined, from: ShipEntity, mark: ShipEntity): boolean {
    const speed = Math.abs(from.speed) / from.shipClass.maxSpeed;
    switch (make?.bonus?.when) {
      case 'near': return gap(from.position, mark.position) <= WHEN.near;
      case 'behind': return SpaceCombatEngine.calculateShieldArcHit(mark.position, mark.rotation.y, from.position) === 'back';
      case 'slow': return speed <= WHEN.slow;
      case 'fast': return speed >= WHEN.fast;
      default: return false;
    }
  }

  /**
   * One press of a fire key: the gun with this number, or every gun that points at an enemy. Nothing fires without a press.
   * Without a target the press only picks one, so that nobody starts a fight by accident after the last kill.
   * The key for all guns keeps torpedoes for a side without a shield, their own keys fire them at any time.
   */
  fire(engine: SpaceCombatEngine, which?: number) {
    const { ship, safe } = this.me;
    if (ship.isDestroyed) return;
    if (safe) return this.say(ship.position, 'Weapons are off at the outpost', 'note');
    const guns = this.guns();
    const chosen = which === undefined ? guns.filter((g) => !g.held) : guns.slice(which, which + 1);
    if (!guns[which ?? 0]) return;
    if (!this.mobById(ship.targetId) && !guns.some((g) => g.mark)) {
      this.refreshTargets();
      ship.targetId = engine.getSortedTargets(ship)[0]?.id ?? null;
      return;
    }
    this.me.attacking = !!this.mobById(ship.targetId);
    const saved = guns.findIndex((g) => g.held && g.ready);
    if (!chosen.some((g) => g.mark) && saved >= 0) return this.say(ship.position, `A shield is in the way. ${saved + 1} fires the torpedo anyway`, 'note');
    const fired = engine.trigger.press(engine, ship, chosen);
    if (fired || chosen.some((g) => g.mark)) return;
    this.aimless = 1; // says at once what is wrong
    if (guns.some((g) => g.mark)) this.say(ship.position, 'Not in its arc', 'note');
  }

  private holdFire() {
    this.me.attacking = false;
  }

  /** Escape: no target. */
  clearTarget() {
    this.holdFire();
    this.me.ship.targetId = null;
  }

  /** The Wisp's skill: hold to charge. */
  charge(engine: SpaceCombatEngine) {
    if (this.me.safe) this.say(this.me.ship.position, 'Weapons are off at the outpost', 'note');
    else if (this.skillWait() === 0) engine.startPlasmaCharge(this.me.ship);
  }

  /** Tab: the next enemy, but whoever is open comes first. */
  cycle(engine: SpaceCombatEngine) {
    const { ship } = this.me;
    const open = (m?: ShipEntity) => !!m && !m.mob!.def.siege && m.mob!.vent > 0;
    const spent = this.mobs.filter((m) => !m.isDestroyed && open(m) && m.mob!.prey === ship.id && gap(m.position, ship.position) < 70).sort((a, b) => a.hull - b.hull)[0];
    if (spent && !open(this.mobById(ship.targetId))) ship.targetId = spent.id;
    else engine.cycleTarget(ship);
    const next = this.mobById(ship.targetId)?.mob;
    if (next?.mode !== 'fight' || next.prey !== ship.id) this.holdFire();
  }

  /** A click on a ship: picks it, and every further click fires at it. */
  select(engine: SpaceCombatEngine, id: string) {
    const again = this.me.ship.targetId === id;
    this.me.ship.targetId = id;
    if (again && this.mobById(id)) this.fire(engine);
    else if (!again) this.holdFire();
  }

  /** Leads a course around rocks. */
  readonly bend = (heading: number, far: number) => around(this.me.ship, this.rocks, heading, far);

  // ---------------------------------------------------------------- Jumps

  /**
   * Ships fly here exactly as in every other map, but the way to the next camp is long. So a ship on a long course jumps:
   * once it is out of a fight and points the right way, the drive winds up and carries it there in a straight line.
   */
  private runJump(dt: number, engine: SpaceCombatEngine, pilot: Pilot) {
    const { ship } = pilot;
    const { jump } = pilot;
    if (this.trial) return; // nothing is far away there
    const to = ship.waypoint;
    const { wind, speed, least, short, wary } = T.jump;
    const far = to ? gap(to, ship.position) : 0;
    const flight = ShipFlightController.getFlightState(ship);
    const way = to ? Math.atan2(to.x - ship.position.x, to.z - ship.position.z) : 0;
    if (jump.running) {
      const close = this.mobs.some((m) => !m.isDestroyed && m.mob!.def.hostile && gap(m.position, ship.position) < wary);
      if (to && far > short && !close && pilot.calm) {
        ship.rotation.y = way;
        jump.pace = Math.min(speed, jump.pace + speed * 1.4 * dt);
        flight.linearVelocity.x = Math.sin(way) * jump.pace;
        flight.linearVelocity.z = Math.cos(way) * jump.pace;
        flight.angularVelocity = 0;
        return;
      }
      // Comes out at its usual top speed
      Object.assign(jump, { running: false, wound: 0, pace: 0 });
      const { maxSpeed } = ship.shipClass;
      ship.speed = maxSpeed;
      flight.linearVelocity.x = Math.sin(ship.rotation.y) * maxSpeed;
      flight.linearVelocity.z = Math.cos(ship.rotation.y) * maxSpeed;
      engine.emitEffect({ kind: 'warpIn', position: { ...ship.position }, color: '#8fe9ff' });
      return;
    }
    const ready = !!to && far > least && pilot.calm && !flight.boost && Math.abs(wrap(way - ship.rotation.y)) < 0.12 && !around(ship, this.rocks, way, 60);
    jump.wound = ready ? jump.wound + dt : Math.max(0, jump.wound - dt * 2);
    if (jump.wound < wind) return;
    Object.assign(jump, { running: true, pace: ship.speed });
    engine.emitEffect({ kind: 'burst', shipId: ship.id });
    if (pilot === this.me) soundManager.playPowerPreset();
  }

  /** Why no gun reaches the target, or which key fires, for the display. */
  aim: string | null = null;
  private aimless = 0;

  private checkAim(dt: number, engine: SpaceCombatEngine) {
    const { ship, attacking, safe } = this.me;
    const chosen = this.mobById(ship.targetId);
    const fighting = chosen?.mob!.mode === 'fight' && chosen.mob!.prey === ship.id;
    const target = attacking || fighting ? chosen : undefined;
    if (target?.mob!.mode === 'return') this.holdFire(); // it gave up and cannot be hurt on its way home
    const guns = this.guns();
    const wrong = target && !guns.some((g) => g.mark) && (safe ? 'Weapons are off here, leave the ring first' : whyNoGun(ship, target));
    this.aimless = wrong ? this.aimless + dt : 0;
    this.aim = wrong && this.aimless > 0.4 ? wrong : engine.trigger.unsure ? FIRE_HINT : null;
  }

  /** The skill on E for ships that do not charge plasma. */
  useSkill(engine: SpaceCombatEngine) {
    const { ship, setup } = this.me;
    if (ship.isDestroyed) return;
    if (setup.classId === 'vanguard_brawler') {
      if (!engine.useAbility(ship, 'distribute_shields')) return;
      const restored = DirectionalShieldSystem.restoreShields(ship, this.shieldMost(ship) * 0.3);
      engine.emitEffect({ kind: 'mend', position: { ...ship.position }, color: '#38bdf8' });
      if (restored > 1) this.say(ship.position, `+${Math.round(restored)}`, 'heal');
    } else if (setup.classId === 'sanctuary_support') {
      this.mend(engine, this.me, this.byId.get(ship.targetId ?? '')?.ship ?? ship);
    }
  }

  /** The ability or the weapons behind the skill on E. */
  private skillParts(): { currentCooldown: number; cooldown: number }[] {
    const { ship, setup } = this.me;
    if (setup.classId === 'vanguard_brawler') return ship.abilities.filter((a) => a.id === 'distribute_shields');
    return ship.weapons.filter((w) => !isGun(w));
  }

  /** Seconds until the skill on E is ready, and how many there are in all. */
  skillWait = (): number => Math.max(0, ...this.skillParts().map((w) => w.currentCooldown));
  skillTotal = (): number => Math.max(0, ...this.skillParts().map((w) => w.cooldown));

  specialWait(): number {
    return this.me.ship.abilities.find((a) => a.id === this.me.setup.special.ability)?.currentCooldown ?? 0;
  }

  useSpecial(engine: SpaceCombatEngine, pilot: Pilot = this.me): boolean {
    const { ship, setup } = pilot;
    return engine.useAbility(ship, setup.special.ability);
  }

  // ---------------------------------------------------------------- Damage

  /** Every hit in the zone passes through here. Returns true when it is dealt with. */
  interceptDamage(
    engine: SpaceCombatEngine, shooter: ShipEntity, target: ShipEntity, raw: number, weapon: string,
    at: { x: number; y: number; z: number } | undefined, duration: number, beamId?: string, make?: string
  ): boolean {
    const victim = this.byId.get(target.id);
    if (victim) {
      if (victim.safe) return true;
      victim.lastHit = this.time;
      if (victim === this.me) this.modules.struck(engine, shooter, raw);
      return false; // ships use the usual rules with four shields
    }
    if (target.mob) this.hurtMob(engine, shooter, target, raw, weapon, at, duration, beamId, makeOf(make));
    return true;
  }

  private hurtMob(
    engine: SpaceCombatEngine, shooter: ShipEntity, ship: ShipEntity, raw: number, weapon: string,
    at: { x: number; y: number; z: number } | undefined, duration: number, beamId?: string, make?: Make
  ) {
    const mob = ship.mob!;
    const pilot = this.byId.get(shooter.id);
    if (!pilot) return;
    const impact = at ?? SpaceCombatEngine.getTargetImpactPoint(ship, shooter.position);
    if (mob.mode === 'return') {
      if (pilot === this.me && Math.random() < 0.4) this.say(ship.position, 'Evade', 'note');
      return;
    }

    // A mine reports itself with its owner's id, but it has no hull of its own
    const torpedo = DISABLES[weapon];
    const coil = pilot === this.me && weapon !== 'part' ? this.modules : null;
    const { shield: onShield = 1, hull: onHull = 1 } = make?.against ?? AGAINST[weapon] ?? {};
    const against = { shield: onShield * (coil?.fit.coil.against?.shield ?? 1), hull: onHull * (coil?.fit.coil.against?.hull ?? 1) };
    const plasma = weapon.includes('torpedo') && !torpedo && !!shooter.shipClass;
    const { sides, siege } = mob.def;
    const arc = SpaceCombatEngine.calculateShieldArcHit(ship.position, ship.rotation.y, impact);
    // Big numbers are luck, except where they can be earned
    const weak = (siege ? arc === 'back' : mob.vent > 0) ? mob.def.weak : undefined;
    const direct = weapon !== 'splash' && weapon !== 'part';
    const crit = !!weak || (!sides && direct && Math.random() < 0.08);
    let amount = raw * pilot.damage * roll(0.92, 1.08) * (weak ?? (crit ? 1.6 : 1)) * (plasma ? PLASMA : 1) * (isDown(ship, 'shields') ? PART_TUNING.bare : 1);
    if (make?.bonus) amount *= this.pays(make, shooter, ship) ? make.bonus.more : make.bonus.less;
    if (coil) amount *= coil.power(ship, direct);
    if (plasma && sides) amount *= ship.shields[arc].current > 0 ? PLASMA_ON.shield : PLASMA_ON.hull;
    const shield = sides ? ship.shields[arc].current : this.shieldOf(ship);
    amount *= shield > 0 ? against.shield : against.hull;
    let dealt = Math.round(amount);
    pilot.lastHit = mob.hurtAt = this.time;

    if (shield > 0) {
      const left = Math.max(0, shield - amount);
      amount = Math.max(0, amount - shield);
      amount *= against.hull / against.shield; // what is left over hits the hull as this weapon does
      dealt = Math.round(shield - left + amount);
      if (sides) {
        ship.shields[arc].current = left;
        if (!left) this.broken(engine, ship, arc);
      } else Object.values(ship.shields).forEach((a) => (a.current = left / 4));
      engine.shieldImpacts.push({
        id: `shield_impact_${++this.serial}`, shipId: ship.id, position: impact, arc, intensity: 1, duration, beamId,
      });
      engine.createImpactSparks(impact, '#38bdf8', 8);
    }
    if (amount > 0) {
      ship.hull -= amount;
      engine.createImpactSparks(impact, mob.def.creature ? '#7df0e0' : '#ff9a3c', 8, mob.def.creature ? 'energy' : 'hull');
    }
    if (pilot === this.me) {
      this.say(ship.position, `${dealt}`, crit ? 'crit' : 'hit');
      this.meet(mob.kind);
    }

    this.provoke(ship, pilot, dealt);
    if (torpedo && amount > 0 && ship.hull > 0 && mob.def.parts) this.cripple(engine, ship, torpedo, pilot, make?.down);
    if (torpedo && !amount && pilot === this.me) this.say({ ...ship.position, y: 4 }, 'The shield stopped it', 'note');
    if (siege && mob.cast) {
      if (arc !== 'front') mob.cast.hurt += amount;
      if (mob.cast.hurt >= ship.maxHull * siege.breaks) this.backfire(engine, ship, pilot);
    }

    if (plasma) {
      const burst = 11 + raw / 90;
      engine.emitEffect({ kind: 'bloom', position: { ...impact }, color: '#ffb84d', size: burst * 0.55 });
      this.mobs.forEach((other) => {
        if (other !== ship && !other.isDestroyed && gap(other.position, ship.position) < burst) {
          this.hurtMob(engine, shooter, other, raw * PLASMA * 0.5, 'splash', undefined, 0.3);
        }
      });
    }
    if (make?.siphon) this.siphon(pilot, dealt * make.siphon);
    if (make?.burst) {
      const { share, wide } = make.burst;
      this.mobs.filter((other) => other !== ship && !other.isDestroyed && other.mob!.mode === 'fight' && gap(other.position, ship.position) < wide)
        .forEach((other) => this.hurtMob(engine, shooter, other, raw * share, 'splash', undefined, 0.3));
    }
    if (pilot.setup.classId === 'sanctuary_support' && weapon === 'phaser_beam') this.drain(engine, pilot, ship, raw, dealt);
    if (ship.hull <= 0 && !ship.isDestroyed) this.killMob(engine, ship);
  }

  /** Shield for the side of a ship that has the least. A salvo comes in many small hits, so the number is shown once for all of them. */
  private siphon({ ship }: Pilot, amount: number) {
    const share = (side: ShieldArcKey) => ship.shields[side].current / (ship.shields[side].max || 1);
    const weakest = ship.shields[SIDES.reduce((a, b) => (share(b) < share(a) ? b : a))];
    const gain = Math.min(amount, weakest.max - weakest.current);
    weakest.current += gain;
    if (ship === this.me.ship) this.siphoned += gain;
  }
  private siphoned = 0;
  private siphonShown = 0;

  /** Damage from the slots of the player's ship, not from its guns. It grows with the level of the ship, unless it is an `exact` amount. */
  hurt(engine: SpaceCombatEngine, mob: ShipEntity, damage: number, exact = false) {
    this.hurtMob(engine, this.me.ship, mob, exact ? damage / this.me.damage : damage, 'part', undefined, 0.3);
  }

  /** A side of an enemy lost its shield. */
  private broken(engine: SpaceCombatEngine, ship: ShipEntity, side: ShieldArcKey) {
    if (!ship.mob!.def.parts || this.me.ship.targetId !== ship.id) return;
    engine.emitEffect({ kind: 'sparks', position: { ...ship.position }, color: '#8fd8ff', count: 16, surface: 'energy' });
    soundManager.playFaceBreak();
    this.say({ ...ship.position, y: 3 }, `${SIDE_NAMES[side]} side open`.replace(/^./, (c) => c.toUpperCase()), 'crit', '#ffc861');
    if (this.progress.taughtParts) return;
    this.progress.taughtParts = true;
    // This one is about right now, the one before it comes back afterwards
    if (this.hint) this.tips.unshift({ ...this.hint, time: Math.max(5, this.hint.until - this.time) });
    this.hint = null;
    this.tips.unshift({ title: 'You broke a side', text: this.torpedoes.length ? 'Send a torpedo through it. It knocks out the part that it is made for.' : 'All your hits there go into the hull.', time: 9 });
  }

  /** A torpedo hit the hull and knocks out what it is made for. */
  private cripple(engine: SpaceCombatEngine, ship: ShipEntity, part: Part, pilot: Pilot, seconds?: number) {
    const mob = ship.mob!;
    knockOut(ship, part, seconds);
    engine.emitEffect({ kind: 'bloom', position: { ...ship.position, y: 1.2 }, color: '#ffc861', size: 4 });
    engine.emitEffect({ kind: 'sparks', position: { ...ship.position }, color: '#ffc861', count: 26, surface: 'hull' });
    if (part === 'engines' && mob.run) this.packOf(mob.camp).stopRun(ship);
    if (part === 'engines' && mob.def.pack) mob.cast = null; // nobody rams without engines
    if (part === 'weapons' && mob.link) unlink(ship, mob.def.mend!.rest);
    if (pilot === this.me) {
      soundManager.playInterrupted();
      // The name plates of the others show it as well
      if (this.me.ship.targetId === ship.id) this.say({ ...ship.position, y: 5 }, `${PART_NAMES[part]} down!`, 'crit', '#ffc861');
    }
    if (part === 'weapons' && mob.def.siege && mob.cast) this.backfire(engine, ship, pilot);
  }

  /** The ship is about to be lost. Whether something on board saves it. */
  saves = (ship: ShipEntity): boolean => ship === this.me.ship && this.modules.rises();

  /** An announced attack got through the shield of a ship of the players and knocks out a part. */
  private crippled(p: Pilot, from: ShipEntity) {
    const part = from.mob!.def.cripples;
    if (!part || p.ship.isDestroyed || (p === this.me && this.modules.fit.weave.braced)) return;
    p.hurt[part] = PART_TUNING.ours.time;
    p.ship.subsystems[part] = PART_TUNING.ours[part];
    if (p !== this.me) return;
    soundManager.playBreach();
    this.say({ ...p.ship.position, y: 5 }, `${PART_NAMES[part]} hit!`, 'hurt');
  }

  /** The big hits on ships of the players: runs, shots and bursts that were announced. */
  smash(engine: SpaceCombatEngine, from: ShipEntity, p: Pilot, damage: number) {
    const side = SpaceCombatEngine.calculateShieldArcHit(p.ship.position, p.ship.rotation.y, from.position);
    if (p === this.me) damage *= this.modules.takes(true);
    engine.applyDamage(from, p.ship, damage, 'mob_blast');
    if (p === this.me) this.say(p.ship.position, `-${Math.round(damage)}`, 'hurt');
    if (p.ship.shields[side].current <= 0) this.crippled(p, from);
  }

  private repairParts(p: Pilot, dt: number) {
    PARTS.forEach((part) => {
      if (p.hurt[part] <= 0) return;
      p.hurt[part] = Math.max(0, p.hurt[part] - dt);
      if (p.hurt[part] === 0) p.ship.subsystems[part] = 100;
    });
  }

  /** A siege ship lost too much hull while it charged: the shot goes off inside it. */
  private backfire(engine: SpaceCombatEngine, ship: ShipEntity, pilot: Pilot) {
    const mob = ship.mob!;
    const { backfire, vent } = mob.def.siege!;
    const { angle, color } = mob.cast!;
    const damage = ship.maxHull * backfire;
    mob.cast = null;
    mob.vent = vent;
    mob.castIn = mob.def.cast!.cooldown;
    ship.hull -= damage;
    engine.emitEffect({ kind: 'bloom', position: { x: ship.position.x + Math.sin(angle) * 3, y: 1.4, z: ship.position.z + Math.cos(angle) * 3 }, color, size: 5 });
    if (pilot !== this.me) return;
    soundManager.playInterrupted();
    this.say({ ...ship.position, y: 3 }, `Backfire! ${Math.round(damage)}`, 'crit', '#ffb347');
  }

  /** The support ship's beam feeds its shields and jumps to other mobs in the fight. */
  private drain(engine: SpaceCombatEngine, pilot: Pilot, struck: ShipEntity, raw: number, dealt: number) {
    const restored = DirectionalShieldSystem.restoreShields(pilot.ship, dealt * 0.3);
    if (restored < 1) pilot.ship.hull = Math.min(pilot.ship.maxHull, pilot.ship.hull + dealt * 0.15);
    let from = struck;
    const done = new Set([struck.id]);
    for (let jump = 0; jump < 2; jump++) {
      const next = this.mobs
        .filter((m) => !done.has(m.id) && !m.isDestroyed && m.mob!.mode === 'fight' && gap(m.position, from.position) < 26)
        .sort((a, b) => gap(a.position, from.position) - gap(b.position, from.position))[0];
      if (!next) return;
      done.add(next.id);
      engine.beamEffects.push({
        id: `beam_chain_${++this.serial}`, targetId: next.id, sourcePos: { ...from.position },
        targetPos: { ...next.position }, color: '#5ef0c0', thickness: 0.8, duration: 0.5, maxDuration: 0.5, style: 'siphon',
      });
      this.hurtMob(engine, pilot.ship, next, raw * 0.6, 'chain', undefined, 0.4);
      from = next;
    }
  }

  private mend(engine: SpaceCombatEngine, pilot: Pilot, patient: ShipEntity): boolean {
    let used = false;
    const before = this.health(patient);
    pilot.ship.weapons.forEach((weapon, i) => {
      if ((weapon.isHealHull || weapon.isHealShield) && engine.fireWeapon(pilot.ship, i, patient)) used = true;
    });
    const gain = Math.round(this.health(patient) - before);
    if (gain > 0 && (pilot === this.me || patient === this.me.ship)) this.say(patient.position, `+${gain}`, 'heal');
    return used;
  }

  shieldOf(ship: ShipEntity): number {
    return Object.values(ship.shields).reduce((sum, a) => sum + a.current, 0);
  }

  /** All four sides when they are full. */
  shieldMost(ship: ShipEntity): number {
    return Object.values(ship.shields).reduce((sum, a) => sum + a.max, 0);
  }

  private health(ship: ShipEntity) {
    return ship.hull + this.shieldOf(ship);
  }

  /** The mob turns on whoever hurt it, and its camp may join in. */
  provoke(ship: ShipEntity, pilot: Pilot, amount: number) {
    const mob = ship.mob!;
    mob.threat.set(pilot.ship.id, (mob.threat.get(pilot.ship.id) ?? 0) + Math.max(1, amount));
    if (mob.mode !== 'idle') return;
    mob.mode = 'fight';
    mob.attackIn = roll(0.5, 1.4);
    mob.castIn = mob.def.siege ? roll(0.6, 1.4) : roll(1.8, 3.2);
    if (!mob.def.hostile) return; // grazing herds do not stand up for each other
    this.mobs.forEach((mate) => {
      const other = mate.mob!;
      if (mate === ship || mate.isDestroyed || other.mode !== 'idle' || other.camp !== mob.camp || !other.def.hostile) return;
      if (gap(mate.position, ship.position) < T.help) this.provoke(mate, pilot, 1);
    });
  }

  private killMob(engine: SpaceCombatEngine, ship: ShipEntity) {
    const mob = ship.mob!;
    ship.hull = 0;
    ship.isDestroyed = true;
    engine.destroyMob(ship, mob.def.creature);
    // Its cargo goes up with it
    if (mob.def.siege) [-1, 1].forEach((side) => engine.emitEffect({ kind: 'explosion', size: 3.4, position: { x: ship.position.x + side * roll(2, 5), y: roll(0, 2), z: ship.position.z + roll(-4, 4) } }));
    mob.mode = 'dead';
    mob.vent = 0;
    mob.run = null;
    mob.link = null;
    if (mob.cast && mob.def.swell) burstBell(this, engine, ship, null);
    if (mob.def.pack?.leads && this.mobs.some((m) => !m.isDestroyed && m.mob!.camp === mob.camp && m.mob!.def.pack && m.mob!.mode === 'fight')) {
      this.packOf(mob.camp).scatter(engine);
      if (mob.prey === this.me.ship.id) {
        soundManager.playInterrupted();
        // Over the player's own ship: the leader is often out of view
        this.say({ ...this.me.ship.position, y: 4 }, 'Pack scattered!', 'crit', '#8fe9ff');
      }
    }
    mob.timer = mob.camp.respawn * roll(0.85, 1.25);
    mob.cast = null;

    const mine = (mob.threat.get(this.me.ship.id) ?? 0) / Math.max(1, ship.maxHull);
    mob.threat.clear();
    this.pilots.forEach((pilot) => {
      if (pilot.ship.targetId === ship.id) this.nextTarget(pilot);
    });
    // Everybody who did a fair share of the work gets the full reward
    if (mine < 0.1) return;
    this.modules.killed();
    this.reward(ship);
  }

  private reward(ship: ShipEntity) {
    if (this.trial) return;
    const mob = ship.mob!;
    const p = this.progress;
    p.kills++;
    if (p.shop && p.kills >= p.shop.until) {
      if (offers(p).length) this.tell('system', 'The shop at the outpost has new weapons.');
    }
    this.chain.count = Math.min(this.chain.count + 1, 999);
    this.chain.left = this.chain.total = mob.def.chain ?? T.chainTime;
    const bonus = 1 + T.chainStep * Math.min(this.chain.count - 1, T.chainMax);
    const xp = Math.max(1, Math.round(mob.def.xp * (mob.loaded ? T.loaded.xp : 1) * (1 + T.mob.xp * (mob.level - 1)) * xpShare(mob.level - p.level) * bonus));
    this.gainXp(xp, ship.position);
    this.count('kill', mob);

    const count = mob.def.pods ?? 1;
    const pods = Array.from({ length: count }, (_, i): LootPod => {
      const turn = ((i + Math.random() * 0.5) / count) * Math.PI * 2;
      const far = count > 1 ? 5 : 0;
      return {
        id: `loot_${++this.serial}`, x: ship.position.x + Math.cos(turn) * far, y: 0, z: ship.position.z + Math.sin(turn) * far, age: -0.25 * i,
        color: '#ffd98a', credits: Math.round((4 + 2.5 * mob.level) * roll(0.7, 1.4) * (mob.loaded ? T.loaded.credits : 1)), pulled: false,
      };
    });
    const [pod] = pods;
    if (count > 1 || Math.random() < 0.65) pod.material = mob.kind;
    // The first one comes early, so that the first minutes show what loot does
    if (mob.loaded || Math.random() < T.partChance * count || p.kills === 5) pod.part = rollModule(p, mob.kind);
    if (pod.part) pod.color = PART_COLOR;
    // The first two come early, for old players as well
    if (Math.random() < T.weaponChance * count || mob.loaded || p.finds < (p.kills >= 8 ? 2 : p.kills >= 2 ? 1 : 0)) {
      p.finds++;
      const weapon = rollWeapon(p, mob.kind);
      pods.push({ ...pod, id: `loot_${++this.serial}`, x: ship.position.x + 3, credits: 0, material: undefined, part: undefined, weapon, color: weapon.color, pulled: false });
    }
    this.loot.push(...pods);
    this.revision++;
  }

  private gainXp(amount: number, at: Spot) {
    const p = this.progress;
    if (p.level >= T.maxLevel) return;
    p.xp += amount;
    this.say({ x: at.x, y: 3, z: at.z }, `+${amount} XP`, 'xp');
    while (p.level < T.maxLevel && p.xp >= xpToNext(p.level)) {
      p.xp -= xpToNext(p.level);
      p.level++;
      this.levelUp();
    }
    if (p.level >= T.maxLevel) p.xp = 0;
    this.revision++;
  }

  private levelUp() {
    const { level } = this.progress;
    this.me.level = level;
    this.equip(true);
    this.leveled = true;
    this.show(`Level ${level}`, level >= T.maxLevel ? 'As strong as a ship gets out here' : 'Hull, shields and weapons improved, ship repaired', '#ffd76a', 4.5);
    this.tell('xp', `You reached level ${level}.`, '#ffd76a');
  }
  private leveled = false;

  /** Applies the level and what is in the slots to the player's ship. */
  private equip(heal: boolean) {
    const { level } = this.progress;
    const { ship, setup } = this.me;
    const { engine, shield, weave } = this.modules.fit;
    const { maxSpeed, turnRate, mass = 1500 } = classOf(setup);
    strengthen(ship, setup, level, heal, shield.sides, weave.hull);
    this.me.damage = damageAt(level);
    ShipFlightController.getFlightState(ship).mass = ship.shipClass.mass = mass * (weave.weight ?? 1);
    this.me.speed = ship.shipClass.maxSpeed = maxSpeed * (engine.top ?? 1);
    ship.shipClass.turnRate = turnRate * (engine.turn ?? 1);
    ship.drive = engine.drive;
  }

  private count(type: 'kill' | 'collect', mob: { kind: MobKind; camp?: Camp }) {
    const p = this.progress;
    p.contracts.forEach((c) => {
      const def = contractDef(c.id)!;
      const { goal } = def;
      if (goal.type !== type || (goal.kind && goal.kind !== mob.kind) || (goal.area && goal.area !== mob.camp?.area)) return;
      c.have = Math.min(goal.count, c.have + 1);
    });
    const done = p.contracts.filter((c) => c.have >= contractDef(c.id)!.goal.count);
    if (!done.length) return;
    p.contracts = p.contracts.filter((c) => !done.includes(c));
    done.forEach((c) => {
      const def = contractDef(c.id)!;
      const xp = contractXp(def, p.level);
      const credits = Math.round(xp * 0.6);
      p.finished.push(def.id);
      if (p.finished.length > 20) p.finished.shift();
      p.credits += credits;
      this.show('Contract complete', `${def.title}: +${xp} XP, +${credits} credits`, '#7ce7c4', 4);
      soundManager.playContractDone();
      this.tell('contract', `${def.title} complete: +${xp} XP, +${credits} credits.`, '#7ce7c4');
      this.gainXp(xp, this.me.ship.position);
    });
    refillContracts(p).forEach((def) => this.tell('contract', `New contract: ${def.title}.`));
  }

  // ---------------------------------------------------------------- Every step

  update(dt: number, engine: SpaceCombatEngine) {
    this.time += dt;
    if (!this.arrived && !this.trial) {
      this.arrived = true;
      this.tell('system', 'Welcome to Haven Reach. Nothing attacks inside the ring of the outpost.');
      if (this.progress.remade) {
        delete this.progress.remade;
        this.tell('system', 'Weapons have no quality or damage bonus any more. Yours became makes that are good at one thing each, see your inventory (I).', '#ffd76a');
      }
      const { traded } = this.progress;
      if (traded) {
        delete this.progress.traded;
        this.tell('system', `The outpost took your old gear for ${traded} credits. Coils and weaves are now a choice like engines and shields: each gives one thing and costs another.`, '#ffd76a');
        this.teachSlots(`You have ${traded} more credits for it.`);
      }
    }
    if (this.leveled) {
      this.leveled = false;
      engine.emitEffect({ kind: 'levelUp', shipId: this.me.ship.id });
      soundManager.outOfEarshot = false;
      soundManager.playLevelUp();
    }
    this.chain.left = Math.max(0, this.chain.left - dt);
    if (this.chain.left === 0) this.chain.count = 0;
    if (this.banner && this.time > this.banner.until) this.banner = null;
    if (this.hint && this.time > this.hint.until) this.hint = null;
    if (!this.hint && this.tips.length) {
      const { title, text, time } = this.tips.shift()!;
      this.hint = { title, text, until: this.time + time };
      this.revision++;
    }

    // Mines are made for raid bosses, here one clears a pack
    engine.ordnances.forEach((mine) => {
      if (this.tuned.has(mine)) return;
      this.tuned.add(mine);
      mine.damage = 85;
      mine.armingTimer = 0.8;
      mine.hazardRadius = 26;
    });

    this.slow -= dt;
    if (this.slow <= 0) {
      this.slow = 0.25;
      this.refreshTargets();
      this.lookAround();
    }
    this.modules.update(dt, engine);
    if ((this.siphonShown += dt) > 0.5 && this.siphoned >= 1) {
      this.say(this.me.ship.position, `+${Math.round(this.siphoned)}`, 'heal');
      this.siphoned = this.siphonShown = 0;
    }
    this.pilots.forEach((pilot) => this.updatePilot(dt, engine, pilot));
    this.camps.forEach((camp) => {
      const members = this.mobs.filter((m) => m.mob!.camp === camp && m.mob!.def.pack && m.mob!.mode === 'fight');
      if (members.length || this.packs.has(camp)) this.packOf(camp).think(dt, members);
    });
    this.mobs.forEach((ship) => this.updateMob(dt, engine, ship));
    this.updateLoot(dt);
    this.smallTalk(dt);
  }

  /** Only mobs nearby can be picked with Tab. */
  private refreshTargets() {
    const { ship } = this.me;
    this.mobs.forEach((m) => (m.is_lockable = !m.isDestroyed && m.mob!.mode !== 'return' && gap(m.position, ship.position) < 105));
    const target = this.mobById(ship.targetId);
    if (target && gap(target.position, ship.position) > 150) {
      ship.targetId = null;
      this.me.attacking = false;
    }
  }

  private lookAround() {
    if (this.trial) return this.judge();
    const { ship } = this.me;
    const p = this.progress;
    if (!p.taughtShop && this.me.safe && p.credits >= SHOP.price) {
      p.taughtShop = true;
      this.tips.push({ title: `You have ${p.credits} credits`, text: 'Press B for the weapon shop here at the outpost.', time: 9 });
    }
    // Once there is something that the pilot could have
    if (!p.taughtSlots && p.taughtShop && this.me.safe && MODULES.some((m) => !owns(p, m) && !missing(p, m))) this.teachSlots();
    const area = AREAS.find((a) => gap(a, ship.position) < a.radius) ?? null;
    if (area && area !== this.area && !this.me.safe) {
      const first = !this.progress.visited.includes(area.id);
      this.show(area.name, `Levels ${area.levels[0]} to ${area.levels[1]}`, area.color, 3.5);
      if (first) {
        this.progress.visited.push(area.id);
        this.tell('system', `Discovered ${area.name}.`, area.color);
        this.gainXp(15 * area.levels[0], ship.position);
      }
    }
    this.area = area;
    this.mobs.forEach(({ mob, name, isDestroyed, position }) => {
      if (!mob!.loaded || mob!.seen || isDestroyed || gap(position, ship.position) > 90) return;
      mob!.seen = true;
      this.tell('system', `A ${name} is close by. It fires twice in a row, and it carries a weapon and a part for your ship.`, '#ffd76a');
    });
  }

  private teachSlots(more = '') {
    this.progress.taughtSlots = true;
    this.tips.push({ title: 'Your ship has slots for an engine, a shield, a coil and a weave', text: `Press U to choose. ${more}`.trim(), time: 9 });
    this.revision++;
  }

  /** The combat test: how long the fight took, and what came of it. */
  private begun = 0;
  private judge() {
    if (!this.begun && this.mobs.some((m) => m.mob!.mode === 'fight')) this.begun = this.time;
    if (this.result || !this.begun) return;
    const lost = this.me.ship.isDestroyed;
    if (!lost && this.mobs.some((m) => !m.isDestroyed)) return;
    this.result = { won: !lost, seconds: this.time - this.begun };
  }
  result: { won: boolean; seconds: number } | null = null;

  private updatePilot(dt: number, engine: SpaceCombatEngine, pilot: Pilot) {
    const { ship } = pilot;
    this.repairParts(pilot, pilot.safe || ship.isDestroyed ? 99 : dt);
    if (ship.isDestroyed) {
      if (pilot.gone === 0 && pilot === this.me && !this.trial) this.tell('system', 'Your ship was lost. The outpost is towing you back.', '#ff8d7a');
      pilot.gone += dt;
      pilot.attacking = false;
      if (!this.trial && pilot.gone > (pilot.captain ? 9 : T.respawn)) this.revive(pilot);
      return;
    }

    const centre = Math.hypot(ship.position.x, ship.position.z);
    pilot.safe = !this.trial && centre < T.safeRadius;
    const edge = this.trial ? TRIAL.edge : T.edge;
    if (centre > edge) {
      ship.position.x *= edge / centre;
      ship.position.z *= edge / centre;
      if (pilot === this.me && !this.banner && !this.trial) this.show('Edge of the Reach', 'Only dust from here on', '#9fb4c8', 2.5);
    }

    // Out of a fight ships repair themselves and can jump
    const hunted = this.mobs.some((m) => m.mob!.prey === ship.id && m.mob!.mode === 'fight');
    pilot.calm = pilot.safe || (!hunted && this.time - pilot.lastHit > T.calmAfter);
    ship.shipClass.maxSpeed = pilot.speed;
    if (pilot.calm) {
      const share = (pilot.safe ? T.safeRepair : T.calmRepair) * dt;
      ship.hull = Math.min(ship.maxHull, ship.hull + ship.maxHull * share);
      Object.values(ship.shields).forEach((arc) => (arc.current = Math.min(arc.max, arc.current + arc.max * share * 1.6)));
    }

    const charge = ship.plasmaCharge;
    if (charge) charge.chargeTime = Math.min(charge.chargeTime, charge.maxChargeTime);

    if (pilot === this.me) {
      this.checkAim(dt, engine);
    }
    if (pilot.captain) this.flyCaptain(dt, engine, pilot);
    if (!pilot.captain || ship.waypoint) this.runJump(dt, engine, pilot);
    else if (hunted && !this.mobById(ship.targetId) && !this.byId.has(ship.targetId ?? '')) this.nextTarget(pilot);
    if (pilot.captain) this.fireAtWill(engine, pilot);
  }

  private revive(pilot: Pilot) {
    const { ship } = pilot;
    pilot.gone = 0;
    pilot.lastHit = -99;
    ship.isDestroyed = false;
    ship.targetId = null;
    ship.weapons.forEach((w) => (w.currentCooldown = 0));
    ship.abilities.forEach((a) => (a.currentCooldown = 0));
    if (ship.plasmaCharge) Object.assign(ship.plasmaCharge, { isCharging: false, chargeTime: 0 });
    if (pilot === this.me) this.equip(true);
    else strengthen(ship, pilot.setup, pilot.level, true);
    this.place(ship, roll(-14, 14), roll(8, 20), roll(-0.5, 0.5));
    if (pilot.captain) Object.assign(pilot.captain, { camp: null, rest: 6, retreat: false });
  }

  /** Everybody who fights this ship. */
  private foesOf(ship: ShipEntity): ShipEntity[] {
    return this.mobs.filter((m) => !m.isDestroyed && m.mob!.mode === 'fight' && m.mob!.prey === ship.id && gap(m.position, ship.position) < 90);
  }

  /** Whom a gun would hit from here: the target, or somebody else in the fight. */
  private markFor(pilot: Pilot, weapon: Weapon, foes: ShipEntity[], willing: boolean): ShipEntity | undefined {
    const { ship } = pilot;
    const target = this.mobById(ship.targetId);
    const reach = (m: ShipEntity) => gap(m.position, ship.position) <= weapon.range - 1
      && SpaceCombatEngine.isInFiringArc(ship.position, ship.rotation.y, m.position, weapon.firingArc, weapon);
    if (target && target.mob!.mode !== 'return' && (willing || foes.includes(target)) && reach(target)) return target;
    // Whoever has burnt-out engines first, then whoever is closest to gone
    return foes.filter(reach).sort((a, b) => +(b.mob!.vent > 0) - +(a.mob!.vent > 0) || a.hull - b.hull)[0];
  }

  /** The guns of a captain fire by themselves. */
  private fireAtWill(engine: SpaceCombatEngine, pilot: Pilot) {
    const { ship } = pilot;
    const foes = this.foesOf(ship);
    if (pilot.safe || (!pilot.attacking && !foes.length)) return;
    ship.weapons.forEach((weapon, i) => {
      if (weapon.currentCooldown > 0 || weapon.isTorpedo || isHeal(weapon)) return;
      const mark = this.markFor(pilot, weapon, foes, pilot.attacking);
      if (mark) engine.fireWeapon(ship, i, mark);
    });
  }

  /** After a kill: whoever is still in the fight. */
  private nextTarget(pilot: Pilot) {
    const { ship } = pilot;
    const next = this.mobs
      .filter((m) => m.mob!.mode === 'fight' && m.mob!.prey === ship.id && gap(m.position, ship.position) < 90)
      .sort((a, b) => gap(a.position, ship.position) - gap(b.position, ship.position))[0];
    ship.targetId = next?.id ?? null;
    pilot.attacking = !!next;
  }

  // ---------------------------------------------------------------- Mobs

  private readonly packs = new Map<Camp, Pack>();
  private packOf(camp: Camp): Pack {
    if (!this.packs.has(camp)) this.packs.set(camp, new Pack(this));
    return this.packs.get(camp)!;
  }

  private updateMob(dt: number, engine: SpaceCombatEngine, ship: ShipEntity) {
    const mob = ship.mob!;
    const { def } = mob;
    mob.age += dt;
    mob.timer -= dt;

    runParts(ship, dt);

    if (mob.mode === 'dead') {
      if (mob.timer > 0) return;
      // Nobody should see one appear on top of them
      if (this.pilots.some((p) => !p.ship.isDestroyed && gap(p.ship.position, mob.home) < 24)) {
        mob.timer = 3;
        return;
      }
      setMobLevel(ship);
      ship.isDestroyed = false;
      this.place(ship, mob.home.x + roll(-4, 4), mob.home.z + roll(-4, 4), roll(-3, 3));
      Object.assign(mob, { mode: 'idle', timer: 1, age: 0, prey: null, vent: 0, cast: null, run: null, link: null, goal: { ...mob.home } });
      engine.emitEffect({ kind: 'warpIn', position: { ...ship.position }, color: def.creature ? '#7df0e0' : '#ffb27a' });
      return;
    }

    if (mob.mode === 'idle') {
      this.graze(ship, mob);
      if (def.hostile && def.aggro > 0 && mob.age > 3) {
        const near = this.pilots.find((p) => {
          if (p.safe || p.ship.isDestroyed) return false;
          const over = mob.level - p.level;
          const notice = p === this.me ? this.modules.fit.weave.hidden?.notice ?? 1 : 1;
          return gap(p.ship.position, ship.position) < def.aggro * clamp(1 + over * 0.12, 0.35, 1.3) * notice;
        });
        if (near) this.provoke(ship, near, 1);
      }
      return;
    }

    if (mob.mode === 'return') {
      this.steer(ship, mob.home, def.speed * 1.8);
      ship.shipClass.maxSpeed = def.speed * 1.8;
      ship.hull = Math.min(ship.maxHull, ship.hull + ship.maxHull * 0.3 * dt);
      if (gap(ship.position, mob.home) < 9) {
        ship.hull = ship.maxHull;
        Object.values(ship.shields).forEach((a) => (a.current = a.max));
        Object.assign(mob, { mode: 'idle', timer: 2 });
      }
      return;
    }

    // In a fight: after the ship that hurt it most
    const prey = this.pilots
      .filter((p) => mob.threat.has(p.ship.id) && !p.ship.isDestroyed && !p.safe && gap(p.ship.position, ship.position) < T.sight)
      .sort((a, b) => mob.threat.get(b.ship.id)! - mob.threat.get(a.ship.id)!)[0];
    if (!prey || gap(ship.position, mob.home) > (this.trial ? 9 : 1) * T.leash * (this.time - mob.hurtAt < T.grudge.time ? T.grudge.reach : 1)) {
      Object.assign(mob, { mode: 'return', prey: null, cast: null, run: null, link: null, vent: 0, parts: wholeParts() });
      mob.threat.clear();
      this.pilots.forEach((p) => {
        if (p.ship.targetId === ship.id) this.nextTarget(p);
      });
      return;
    }
    mob.prey = prey.ship.id;
    ship.shipClass.maxSpeed = def.speed;
    const distance = gap(prey.ship.position, ship.position);
    const power = 1 + T.mob.damage * (mob.level - 1);

    this.act(dt, engine, ship, prey, power, distance);
    if (isDown(ship, 'engines')) ship.targetSpeed = ship.targetAngularVelocity = 0;
  }

  /** What each kind does in a fight. */
  private act(dt: number, engine: SpaceCombatEngine, ship: ShipEntity, prey: Pilot, power: number, distance: number) {
    const mob = ship.mob!;
    const { def } = mob;
    if (def.siege) return this.siege(dt, engine, ship, mob, prey, power);
    if (def.pack) return this.packOf(mob.camp).fly(dt, engine, ship, prey, power);
    if (def.swell) return flyBell(this, dt, engine, ship, prey, power);
    if (def.mend) return flyMender(this, dt, engine, ship, prey, power);

    // Heavy ships turn slowly: nothing stays behind one for long, where no gun reaches it
    const { position, rotation } = prey.ship;
    const behind = Math.abs(wrap(Math.atan2(ship.position.x - position.x, ship.position.z - position.z) - rotation.y)) > 2.1;
    mob.behind = behind ? mob.behind + dt : Math.max(0, mob.behind - dt);
    if (mob.behind > 2.5) {
      mob.side = -mob.side as 1 | -1;
      mob.behind = -5;
    }
    this.circle(ship, mob, position, distance);
    this.keepApart(dt, ship, mob);
    mob.attackIn -= dt;
    if (def.attack && mob.attackIn <= 0 && distance <= def.attack.range) {
      mob.attackIn = def.attack.cooldown * roll(0.85, 1.2);
      this.shoot(engine, ship, prey.ship, def.attack.damage * power, def.attack.color, def.attack.pulse ?? 1);
    }
  }

  /**
   * A siege ship takes turns: it brings its bow round to its prey, holds still to charge a shot along it, then cools down.
   * It can only turn in the first of the three, and that is what makes it easy to beat for those who fly around it.
   */
  private siege(dt: number, engine: SpaceCombatEngine, ship: ShipEntity, mob: MobState, prey: Pilot, power: number) {
    const { def } = mob;
    const { aim, vent, gun, patience } = def.siege!;
    const { position } = prey.ship;
    const distance = gap(position, ship.position);
    const off = wrap(Math.atan2(position.x - ship.position.x, position.z - ship.position.z) - ship.rotation.y);
    const limit = (def.turn * Math.PI) / 180;
    mob.attackIn -= dt;

    if (mob.cast) {
      ship.targetSpeed = 0;
      ship.targetAngularVelocity = clamp(wrap(mob.cast.angle - ship.rotation.y) * 3, -limit * 2, limit * 2);
      mob.cast.left -= dt;
      if (mob.cast.left > 0) return;
      const second = mob.loaded && !mob.cast.again;
      this.strike(engine, ship, mob, power);
      if (gap(this.me.ship.position, ship.position) < 120) {
        soundManager.outOfEarshot = false;
        soundManager.playSunlance();
      }
      if (second) this.beginCharge(ship, mob, clamp(off, -T.loaded.swing, T.loaded.swing), T.loaded.again, true);
      else Object.assign(mob, { vent, castIn: vent + def.cast!.cooldown * roll(0.85, 1.15) });
      return;
    }

    if (def.attack && mob.attackIn <= 0 && distance <= def.attack.range && Math.abs(off) < gun) {
      mob.attackIn = def.attack.cooldown * roll(0.85, 1.2);
      this.shoot(engine, ship, prey.ship, def.attack.damage * power, def.attack.color, def.attack.pulse ?? 1);
    }
    mob.castIn -= dt;
    if (mob.vent > 0) {
      mob.vent -= dt;
      ship.targetSpeed = 0;
      ship.targetAngularVelocity = 0;
      return;
    }
    // Somebody who stays behind it makes it lose its patience, and it charges at nothing
    const lined = Math.abs(off) < (isDown(ship, 'engines') ? 0.08 : aim);
    if (!isDown(ship, 'weapons') && distance <= def.cast!.within && mob.castIn <= (lined ? 0 : -patience)) {
      this.beginCharge(ship, mob, lined ? off : 0, def.cast!.time);
      if (prey === this.me) soundManager.playCastWarning(lined);
      return;
    }
    this.steer(ship, position, distance > def.distance ? def.speed : 0);
  }

  /** Begins to charge along its bow, turned by `off`. */
  private beginCharge(ship: ShipEntity, mob: MobState, off: number, time: number, again = false) {
    const { name, shape, length, width, color } = mob.def.cast!;
    mob.cast = { name, shape, x: ship.position.x, z: ship.position.z, angle: ship.rotation.y + off, length, width, color, left: time, total: time, hurt: 0, again };
  }

  /** Drifts from spot to spot around its place in the camp. */
  private graze(ship: ShipEntity, mob: MobState) {
    ship.shipClass.maxSpeed = mob.def.speed;
    if (gap(ship.position, mob.goal) < 5 || mob.timer < -14) {
      if (mob.timer > 0) {
        ship.targetSpeed = mob.def.creature ? 1.2 : 0;
        ship.targetAngularVelocity = 0;
        return;
      }
      const turn = Math.random() * Math.PI * 2;
      const r = mob.camp.spread * Math.sqrt(Math.random());
      mob.goal = { x: mob.camp.x + Math.cos(turn) * r, z: mob.camp.z + Math.sin(turn) * r };
      mob.timer = roll(3, 8);
    }
    this.steer(ship, mob.goal, mob.def.speed * 0.24);
  }

  /** Keeps its distance from the prey while moving around it. */
  circle(ship: ShipEntity, mob: MobState, prey: Spot, distance: number) {
    const { def } = mob;
    if (distance > def.distance * 1.35) return this.steer(ship, prey, def.speed);
    const toPrey = Math.atan2(prey.x - ship.position.x, prey.z - ship.position.z);
    // 90 degrees off is a circle, more than that moves away
    const off = clamp(1.57 + (1 - distance / def.distance) * 1.6, 0.9, 2.5) * mob.side;
    const heading = toPrey + off;
    this.steer(ship, { x: ship.position.x + Math.sin(heading) * 20, z: ship.position.z + Math.cos(heading) * 20 }, def.speed * 0.62);
  }

  steer(ship: ShipEntity, to: Spot, speed: number) {
    ship.waypoint = null;
    let heading = Math.atan2(to.x - ship.position.x, to.z - ship.position.z);
    if (speed > 0) heading += around(ship, this.rocks, heading, gap(to, ship.position));
    const off = wrap(heading - ship.rotation.y);
    const limit = (ship.shipClass.turnRate * Math.PI) / 180;
    ship.targetAngularVelocity = clamp(off * 3, -limit, limit);
    // Slow enough to come round to a spot nearby instead of circling it
    const tight = Math.abs(off) > 0.35 ? Math.max(3, limit * gap(to, ship.position) * 0.5) : speed;
    ship.targetSpeed = Math.min(tight, speed * (Math.abs(off) > 1.3 ? 0.55 : 1));
  }

  keepApart(dt: number, ship: ShipEntity, mob: MobState) {
    this.mobs.forEach((other) => {
      if (other === ship || other.isDestroyed || other.mob!.prey !== mob.prey) return;
      const dx = ship.position.x - other.position.x;
      const dz = ship.position.z - other.position.z;
      const distance = Math.hypot(dx, dz) || 0.1;
      if (distance > 13) return;
      const push = ((13 - distance) * dt * 0.9) / distance;
      ship.position.x += dx * push;
      ship.position.z += dz * push;
    });
  }

  shoot(engine: SpaceCombatEngine, from: ShipEntity, to: ShipEntity, damage: number, color: string, pulses: number) {
    if (isDown(from, 'weapons')) return;
    if (to === this.me.ship) damage *= this.modules.takes(false);
    for (let i = 0; i < pulses; i++) {
      engine.projectiles.push({
        id: `mob_shot_${++this.serial}`, ownerId: from.id, targetId: to.id, weaponType: 'mob_pulse' as never,
        position: { ...from.position }, velocity: { x: 0, y: 0, z: 0 }, damage: (damage * roll(0.88, 1.12)) / pulses,
        isTorpedo: false, isPulse: true, launchDelay: i * 0.12, hasLaunched: false, color, lifetime: 1.2,
      });
    }
  }

  /** An announced attack goes off: whoever is still inside the marked ground is hit. Without `power` it only looks like it. */
  strike(engine: SpaceCombatEngine, ship: ShipEntity, mob: MobState, power: number | null): boolean {
    const cast = mob.cast!;
    mob.cast = null;
    const along = { x: Math.sin(cast.angle), z: Math.cos(cast.angle) };
    engine.emitEffect({
      kind: 'strike', shape: cast.shape, position: { x: cast.x, y: 0, z: cast.z }, angle: cast.angle, length: cast.length, width: cast.width, color: cast.color,
    });
    if (power === null) return false;
    let hit = false;
    const damage = mob.def.cast!.damage * power;
    this.pilots.forEach((p) => {
      if (p.ship.isDestroyed || p.safe) return;
      const dx = p.ship.position.x - cast.x;
      const dz = p.ship.position.z - cast.z;
      const ahead = dx * along.x + dz * along.z;
      const aside = Math.abs(dx * along.z - dz * along.x);
      const inside = cast.shape === 'circle' ? Math.hypot(dx, dz) < cast.length + 1 : ahead > 0 && ahead < cast.length && aside < cast.width / 2 + 1.5;
      if (inside) {
        hit = true;
        this.smash(engine, ship, p, damage);
      } else if (p === this.me && Math.hypot(dx, dz) < cast.length + 14) {
        this.say(p.ship.position, 'Dodged', 'note', '#8fe9ff');
      }
    });
    return hit;
  }

  mobsIn(at: Spot, radius: number): ShipEntity[] {
    return this.mobs.filter((m) => !m.isDestroyed && gap(m.position, at) < radius);
  }

  /** Damage that a mob takes from one of its own kind. It counts for the pilot who made that happen. */
  scorch(engine: SpaceCombatEngine, ship: ShipEntity, pilot: Pilot, amount: number) {
    ship.hull -= amount;
    this.provoke(ship, pilot, amount);
    engine.createImpactSparks(ship.position, '#ff7ab8', 14, 'energy');
    if (pilot === this.me) this.say(ship.position, `${Math.round(amount)}`, 'crit');
    if (ship.hull <= 0) this.killMob(engine, ship);
  }

  // ---------------------------------------------------------------- Loot

  private updateLoot(dt: number) {
    const { ship } = this.me;
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const pod = this.loot[i];
      pod.age += dt;
      if (pod.age > 90) {
        this.loot.splice(i, 1);
        continue;
      }
      if (ship.isDestroyed || pod.age < 0.7) continue;
      const distance = gap(pod, ship.position);
      if (distance < T.lootReach) pod.pulled = true;
      if (!pod.pulled) continue;
      const step = Math.min(distance, (18 + 26 * pod.age) * dt);
      pod.x += ((ship.position.x - pod.x) / (distance || 1)) * step;
      pod.z += ((ship.position.z - pod.z) / (distance || 1)) * step;
      if (distance < 5) {
        this.loot.splice(i, 1);
        this.collect(pod);
      }
    }
  }

  private collect(pod: LootPod) {
    const p = this.progress;
    const parts = [`${pod.credits} credits`];
    soundManager.outOfEarshot = false;
    soundManager.playPickup();
    if (pod.weapon) return this.stow(pod.weapon);
    p.credits += pod.credits;
    if (pod.material) {
      const have = (p.materials[pod.material] = (p.materials[pod.material] ?? 0) + 1);
      const next = wanting(p, pod.material);
      parts.push(MOBS[pod.material].drop + (next.length ? ` (${have} of ${next[0].built!.count})` : ''));
      if (have === next[0]?.built!.count) {
        const names = next.map((m) => m.name).join(' or ');
        this.tell('system', `You have enough ${MOBS[pod.material].drop} for a ${names}. The outpost can build it.`, PART_COLOR);
        this.show(names, 'The outpost can build it for you now (U)', PART_COLOR, 4);
      }
      this.count('collect', { kind: pod.material });
    }
    if (pod.material || pod.part) this.tell('loot', parts.join(', ')); // the other pods of a big ship need no line of their own
    this.say({ ...this.me.ship.position, y: 4 }, pod.material ? MOBS[pod.material].drop : `+${pod.credits} credits`, 'loot');
    if (pod.part) this.unpack(pod.part);
    this.revision++;
  }

  /** The player has a new weapon. Where it belongs is up to the player. */
  private stow(weapon: YardWeapon) {
    const p = this.progress;
    const { name, color, make } = weapon;
    this.revision++;
    if (!take(p, weapon)) {
      p.credits += SPARE;
      return this.tell('loot', `You have a ${name.toLowerCase()} already. Sold for ${SPARE} credits.`, color);
    }
    this.say({ ...this.me.ship.position, y: 4 }, name, 'loot', color);
    this.tell('loot', `${name} found.`, color);
    this.show(name, `${make.gives}. In your inventory (I)`, color, 4);
    if (!p.taughtHold) this.tips.push({ title: 'You found a new weapon', text: 'Press I and drag it onto as many hardpoints as you like.', time: 9 });
    p.taughtHold = true;
  }

  /** The player found something for a slot. Whether it goes in there is up to the player. */
  private unpack(part: Module) {
    const p = this.progress;
    const { name } = part;
    if (owns(p, part)) {
      p.credits += SPARE;
      return this.tell('loot', `You have a ${name} already. Sold for ${SPARE} credits.`, PART_COLOR);
    }
    p.modules.push(part.id);
    this.tell('loot', `${name} found.`, PART_COLOR);
    this.show(name, `${part.gives}. Put it in with U`, PART_COLOR, 4);
    if (!p.taughtSlots) this.teachSlots();
  }

  // ---------------------------------------------------------------- Captains

  private flyCaptain(dt: number, engine: SpaceCombatEngine, pilot: Pilot) {
    const { ship, setup } = pilot;
    const mind = pilot.captain!;
    const foes = this.mobs.filter((m) => m.mob!.mode === 'fight' && m.mob!.prey === ship.id);
    const share = this.health(ship) / (ship.maxHull + this.shieldMost(ship));

    // The healer looks after everyone in reach, the player first
    if (setup.classId === 'sanctuary_support') {
      const patient = [this.me, pilot, ...this.pilots].find((p) =>
        !p.ship.isDestroyed && gap(p.ship.position, ship.position) < setup.ranges && this.health(p.ship) < 0.7 * (p.ship.maxHull + this.shieldMost(p.ship)));
      if (patient) this.mend(engine, pilot, patient.ship);
    }

    if (share < 0.32) mind.retreat = true;
    if (share > 0.9) mind.retreat = false;
    if (mind.retreat) {
      const out = Math.hypot(ship.position.x, ship.position.z) || 1;
      const home = out < T.safeRadius * 0.7 ? { x: ship.position.x + 10, z: ship.position.z } : { x: 0, z: 0 };
      this.steer(ship, home, ship.shipClass.maxSpeed * (out < T.safeRadius * 0.7 ? 0.1 : 1));
      if (out > T.jump.least && !foes.length) ship.waypoint = { x: 0, z: 0 };
      return;
    }

    const living = (camp: Camp) => this.mobs.filter((m) => m.mob!.camp === camp && !m.isDestroyed && m.mob!.mode !== 'return');
    if (!foes.length && (!mind.camp || !living(mind.camp).length)) {
      mind.rest -= dt;
      ship.targetSpeed = Math.min(ship.targetSpeed, 3);
      ship.targetAngularVelocity = 0.1 * mind.side;
      if (mind.rest > 0) return;
      // Leaves the player's camp to the player
      const free = mind.camps
        .map((id) => CAMPS.find((c) => c.id === id)!)
        .filter((c) => c !== mind.camp && living(c).length > 0 && gap(c, this.me.ship.position) > 70);
      if (!free.length) return;
      mind.camp = pick(free);
      mind.rest = roll(4, 9);
      return;
    }

    const wanted = foes.length ? foes : living(mind.camp!);
    let target = this.mobById(ship.targetId);
    if (!target || !wanted.includes(target)) {
      target = [...wanted].sort((a, b) => gap(a.position, ship.position) - gap(b.position, ship.position))[0];
      ship.targetId = target?.id ?? null;
    }
    if (!target) return;
    const distance = gap(target.position, ship.position);
    pilot.attacking = distance < setup.ranges;

    const danger = this.mobs.map((m) => m.mob!.cast).find((c) => c && this.inDanger(c, ship.position));
    if (danger) {
      const side = Math.sign((ship.position.x - danger.x) * Math.cos(danger.angle) - (ship.position.z - danger.z) * Math.sin(danger.angle)) || 1;
      const out = danger.shape === 'lane'
        ? danger.angle + (side * Math.PI) / 2
        : Math.atan2(ship.position.x - danger.x, ship.position.z - danger.z);
      this.steer(ship, { x: ship.position.x + Math.sin(out) * 20, z: ship.position.z + Math.cos(out) * 20 }, ship.shipClass.maxSpeed);
      return;
    }

    if (distance > T.jump.least && !foes.length) {
      // Keeps the course that it has while the target drifts about
      if (!ship.waypoint || gap(ship.waypoint, target.position) > 30) ship.waypoint = { x: target.position.x, z: target.position.z };
      steerTo(ship, ship.waypoint, { bend: (heading, far) => around(ship, this.rocks, heading, far) });
    } else if (distance > 34) {
      this.steer(ship, target.position, ship.shipClass.maxSpeed);
    } else if (setup.classId === 'vector_dragoon' && !ship.weapons.find((w) => w.isTorpedo)?.currentCooldown) {
      this.steer(ship, target.position, 7);
    } else {
      const heading = Math.atan2(target.position.x - ship.position.x, target.position.z - ship.position.z) + (distance < 18 ? 1.9 : 1.35) * mind.side;
      this.steer(ship, { x: ship.position.x + Math.sin(heading) * 20, z: ship.position.z + Math.cos(heading) * 20 }, pilot.speed * 0.6);
    }

    if (setup.classId === 'vector_dragoon') {
      const charge = ship.plasmaCharge!;
      const ready = !ship.weapons.find((w) => w.isTorpedo)?.currentCooldown;
      if (!charge.isCharging && ready && distance < 46) engine.startPlasmaCharge(ship);
      const ahead = SpaceCombatEngine.isInFiringArc(ship.position, ship.rotation.y, target.position, 'forward_45');
      if (charge.isCharging && charge.chargeTime > 1.2 && ahead && distance < 46) engine.releasePlasmaCharge(ship, target);
    }
    const close = foes.filter((m) => gap(m.position, ship.position) < 24).length;
    if (setup.classId === 'vanguard_brawler' && close >= 2) this.useSpecial(engine, pilot);
    if (setup.classId === 'sanctuary_support' && share < 0.5) this.useSpecial(engine, pilot);
  }

  /** Attack runs that would hit the player as things stand: where they come from, in degrees clockwise from the nose. */
  incoming(): { from: number; side: ShieldArcKey; left: number }[] {
    const { ship } = this.me;
    return this.mobs.flatMap((foe) => {
      const { mob } = foe;
      const cast = mob!.def.pack && mob!.cast;
      if (!cast || mob!.prey !== ship.id) return [];
      const dx = ship.position.x - cast.x;
      const dz = ship.position.z - cast.z;
      if (Math.abs(dx * Math.cos(cast.angle) - dz * Math.sin(cast.angle)) > contact(foe, ship)) return [];
      const side = SpaceCombatEngine.calculateShieldArcHit(ship.position, ship.rotation.y, { x: cast.x, y: 0, z: cast.z });
      return [{ from: (-wrap(Math.atan2(-dx, -dz) - ship.rotation.y) * 180) / Math.PI, side, left: cast.left }];
    });
  }

  /** One line about what matters most right now: attacks that are on their way, or a chance to take. */
  alert(): { text: string; good: boolean } | null {
    const { ship } = this.me;
    if (ship.isDestroyed) return null;
    const runs = this.incoming();
    if (runs.length) {
      const sides = [...new Set(runs.map((r) => SIDE_NAMES[r.side]))].join(' and ');
      const bare = runs.some((r) => ship.shields[r.side].current <= 0);
      return { good: false, text: `${runs.length > 1 ? 'Pincer' : 'Attack run'}: ${sides} in ${Math.max(0, runs[0].left).toFixed(1)} s${bare ? ', no shield there' : ''}` };
    }
    const after = this.mobs.filter((m) => m.mob!.prey === ship.id && !m.isDestroyed);
    const bell = after.find((m) => m.mob!.def.swell && m.mob!.cast);
    if (bell) {
      const cast = bell.mob!.cast!;
      const time = `Burst in ${Math.max(0, cast.left).toFixed(1)} s`;
      const caught = this.caughtBy(bell);
      if (this.inRing(bell)) return { good: false, text: `${time}: fly on, out of the ring` };
      return { good: caught > 0, text: `${time}: ${caught ? `${caught} other${caught > 1 ? 's' : ''} in the ring` : 'you are out of the ring'}` };
    }
    if (after.some((m) => m.mob!.link)) return { good: true, text: 'Fly through the green line to steal the repair' };
    return null;
  }

  /** Whether the player would be hit by a Bell that bursts now, and how many mobs would. */
  inRing(bell: ShipEntity): boolean {
    return gap(this.me.ship.position, bell.position) < bell.mob!.cast!.length + 1;
  }
  caughtBy(bell: ShipEntity): number {
    return this.mobsIn(bell.position, bell.mob!.cast!.length + 1).filter((m) => m !== bell && m.mob!.mode === 'fight').length;
  }

  /** What the player can do about an enemy right now. `good` while the ship is where it should be. */
  advice(ship: ShipEntity): { text: string; good: boolean } | null {
    const mob = ship.mob;
    if (!mob || mob.mode !== 'fight') return null;
    const gapSide = this.gapOf(ship);
    if (gapSide && gapSide === this.sideTo(ship)) return { good: true, text: this.torpedoes.some((w) => w.currentCooldown <= 0) ? 'Open side: send a torpedo' : 'Open side: hits go into the hull' };
    const down = PARTS.filter((part) => isDown(ship, part));
    // Behind a siege ship or next to a burnt-out one there is something better to say
    if (down.length && !mob.cast && !mob.run) return { good: true, text: down.map((part) => `${PART_NAMES[part]} down: it ${mob.def.parts![part]}`)[0] };
    if (gapSide && !mob.cast && !mob.run && !mob.def.siege) return { good: false, text: `Its ${SIDE_NAMES[gapSide]} side is open, get around to it` };
    if (mob.def.pack) {
      if (mob.vent > 0) return { good: true, text: 'Burnt out, no shields: shoot it now' };
      if (mob.cast || mob.run) return { good: false, text: 'It is about to ram you' };
      return { good: false, text: mob.def.pack.leads ? 'It sends the skiffs. Without it the pack falls apart' : 'Circling. It opens up after an attack run' };
    }
    if (mob.def.swell) {
      if (mob.vent > 0) return { good: true, text: 'Limp: your hits do double, shoot it now' };
      if (mob.cast) return { good: false, text: 'It follows you until it bursts' };
      return { good: false, text: 'Waits for its turn to swell up' };
    }
    if (mob.def.mend) {
      if (mob.vent > 0) return { good: true, text: 'Shorted out, no shields: shoot it now' };
      return { good: false, text: mob.link ? 'Fly through its line to cut it' : 'Repairs the others through a line' };
    }
    if (!mob.def.siege) return null;
    const side = SpaceCombatEngine.calculateShieldArcHit(ship.position, ship.rotation.y, this.me.ship.position);
    const good = side === 'back';
    if (mob.cast) {
      return good ? { good, text: 'Keep hitting it, the shot can blow up inside' } : { good, text: `${mob.cast.name} in ${mob.cast.left.toFixed(1)} s, fly around behind it` };
    }
    if (mob.vent > 0) return good ? { good, text: 'It cannot turn, hit it now' } : { good, text: `Cooling down for ${mob.vent.toFixed(1)} s, get behind it` };
    if (good) return { good, text: 'Behind it: your hits do 50% more' };
    return { good, text: `${side === 'front' ? 'Thick shield in front' : 'Thin shield on this side'}, none at the back` };
  }

  inDanger(cast: NonNullable<MobState['cast']>, at: Spot): boolean {
    const dx = at.x - cast.x;
    const dz = at.z - cast.z;
    if (cast.shape === 'circle') return Math.hypot(dx, dz) < cast.length + 4;
    const ahead = dx * Math.sin(cast.angle) + dz * Math.cos(cast.angle);
    const aside = Math.abs(dx * Math.cos(cast.angle) - dz * Math.sin(cast.angle));
    return ahead > -4 && ahead < cast.length + 4 && aside < cast.width / 2 + 4;
  }

  private smallTalk(dt: number) {
    this.talkIn -= dt;
    if (this.talkIn > 0) return;
    this.talkIn = roll(45, 100);
    const who = pick(this.pilots.filter((p) => p.captain && !p.ship.isDestroyed));
    if (who) this.tell('chat', pick(SMALL_TALK), undefined, who.ship.name);
  }

  // ---------------------------------------------------------------- Bits and pieces

  mobById(id: string | null | undefined): ShipEntity | undefined {
    return id ? this.mobs.find((m) => m.id === id && !m.isDestroyed) : undefined;
  }

  pilotById(id: string | null | undefined): Pilot | undefined {
    return id ? this.byId.get(id) : undefined;
  }

  private meet(kind: MobKind) {
    if (this.progress.met.includes(kind)) return;
    this.progress.met.push(kind);
    this.tips.push({ title: MOBS[kind].name, text: MOBS[kind].tip, time: 9 });
  }

  private addPilot(ship: ShipEntity, setup: ZoneShip, level: number): Pilot {
    const pilot: Pilot = {
      ship, setup, level, damage: damageAt(level), speed: classOf(setup).maxSpeed, attacking: false, lastHit: -99, calm: true, safe: false, gone: 0, hurt: { engines: 0, weapons: 0, shields: 0 }, jump: { wound: 0, running: false, pace: 0 },
    };
    this.pilots.push(pilot);
    this.byId.set(ship.id, pilot);
    if (!ship.isPlayer) strengthen(ship, setup, level, true);
    return pilot;
  }

  private place(ship: ShipEntity, x: number, z: number, heading: number) {
    ship.position = { x, y: 0, z };
    ship.rotation = { x: 0, y: heading, z: 0 };
    ship.speed = 0;
    ship.targetSpeed = 0;
    ship.targetAngularVelocity = 0;
    ship.waypoint = null;
    ShipFlightController.initFlightState(ship);
  }

  say(at: { x: number; y?: number; z: number }, text: string, kind: FloatKind, color?: string) {
    this.floats.push({ x: at.x, y: at.y ?? 0, z: at.z, text, kind, color });
    if (this.floats.length > 60) this.floats.shift();
  }

  private tell(kind: ChatLine['kind'], text: string, color?: string, who?: string) {
    this.chat.push({ id: ++this.serial, kind, text, color, who });
    if (this.chat.length > 40) this.chat.shift();
  }

  private show(title: string, detail: string, color: string, seconds: number) {
    this.banner = { id: ++this.serial, title, detail, color, until: this.time + seconds };
  }
}

/** Rocks to hide behind. Always the same ones, clear of the camps and the outpost. */
function layoutRocks(): Asteroid[] {
  let seed = 71;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const rocks: Asteroid[] = [];
  for (let tries = 0; tries < 900 && rocks.length < 62; tries++) {
    const area = AREAS[Math.floor(random() * AREAS.length)];
    const turn = random() * Math.PI * 2;
    const r = area.radius * 1.15 * Math.sqrt(random());
    const spot = { x: area.x + Math.cos(turn) * r, z: area.z + Math.sin(turn) * r };
    const radius = 3 + 6 * random() ** 2;
    const free = Math.hypot(spot.x, spot.z) > T.safeRadius + 20
      && CAMPS.every((c) => gap(c, spot) > c.spread + radius + 5)
      && rocks.every((other) => gap(other.position, spot) > other.radius + radius + 28);
    // Practically indestructible: a hunting ground should not wear out
    if (free) rocks.push(Object.assign(new AsteroidObject(`rock_${rocks.length}`, { x: spot.x, y: 0, z: spot.z }, radius, 1e9), { smooth: true }));
  }
  return rocks;
}
