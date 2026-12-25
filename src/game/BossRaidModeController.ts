import { PowerPreset, ShieldArcKey, ShipClass, ShipEntity } from '../types';
import { soundManager } from '../audio/soundManager';
import { BurningGround } from './burningGround';
import { DirectionalShieldSystem } from './DirectionalShieldSystem';
import { flightOf } from './flight';
import { ShipCollisionHandler } from './ShipCollisionHandler';
import { ShipFlightController } from './ShipFlightController';
import { SpaceCombatEngine } from './spaceCombatEngine';

export type RaidRole = 'tank' | 'dps' | 'support';

/** Numbers that set how hard the raid is. Run scripts/raid-sim.ts after changing them. */
export const RAID_TUNING = {
  beam: {
    firstDelay: 9,
    cooldown: 12.5,
    chargeTime: 7,
    /** A healthy ship survives one of these, but not a second stronger one. */
    exposedDamage: 900,
    blockedDamage: 500,
    /** The tank blocks when it is this close to the line from the boss to its target. */
    coverWidth: 15,
    /** Seconds without a broken generator before the beam starts to gain power, and the gain per second. */
    powerGrace: 50,
    powerGrowth: 0.02,
    /** Every beam that gets through makes the next ones stronger, every block takes some of that away. */
    powerPerHit: 0.35,
    powerPerBlock: 0.15,
  },
  generator: {
    hull: 800,
    /** Distance from the centre of the boss. */
    distance: 22,
    openTime: 20,
    rebuildTime: 35,
    /** Share of the damage that lands from anything lighter than a plasma ball or a mine. */
    lightWeaponShare: 0.35,
  },
  /** While a side is open the Leviathan turns it away from the ship that broke its generator. */
  turn: {
    /** Seconds between the break and the turn. */
    delay: 3,
    /** Radians per second, and how quickly it gets there. */
    speed: 0.095,
    push: 0.05,
  },
  fire: {
    firstDelay: 18,
    interval: 16,
    repairsNeeded: 2,
    /** Hull damage per second, rising for as long as the fire burns. */
    startDamage: 20,
    damageGrowth: 4,
    maxDamage: 80,
  },
  /** The support ship. Its beams are in ShipArchetypeDefinitions.ts. */
  support: {
    /** Its own phaser, so that it heals more than it fights. */
    phaserDamage: 7,
    /** What the Aegis Wave gives here, against the one in Haven Reach. */
    wave: 0.5,
  },
};

export type GeneratorState = 'online' | 'open' | 'rebuilding';

/** Feeds one shield side of the boss. Breaking it opens that side for a while. */
export interface ShieldGenerator {
  arc: ShieldArcKey;
  ship: ShipEntity;
  state: GeneratorState;
  /** Seconds left in the open or rebuilding state. */
  timer: number;
}

export interface ReactorFire {
  shipId: string;
  repairsLeft: number;
  burnTime: number;
}

/** Bearing of each shield side from the bow, matching SpaceCombatEngine.calculateShieldArcHit. */
const ARC_BEARING: Record<ShieldArcKey, number> = {
  front: 0,
  starboard: -Math.PI / 2,
  back: Math.PI,
  port: Math.PI / 2,
};

const GENERATOR_NAMES: Record<ShieldArcKey, string> = {
  front: 'Fore',
  starboard: 'Starboard',
  back: 'Aft',
  port: 'Port',
};

const GENERATOR_CLASS: ShipClass = {
  id: 'boss_shield_generator',
  name: 'Shield Generator',
  faction: 'borg',
  description: 'Feeds one shield side of the Omega Leviathan. Charged plasma cracks it, lighter weapons barely scratch it.',
  maxHull: RAID_TUNING.generator.hull,
  maxShieldPerArc: 0,
  turnRate: 0,
  maxSpeed: 0,
  acceleration: 0,
  weaponSlots: [],
  modelType: 'shield_generator',
  defaultPower: { weapons: 0, shields: 0, engines: 0, auxiliary: 0 },
};

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const isAlive = (s: ShipEntity) => !s.isDestroyed && s.hull > 0;

export interface BossTargetedAttackState {
  state: 'idle' | 'charging' | 'firing_flash';
  cooldownTimer: number;
  chargeTimer: number;
  maxChargeTime: number;
  impactFlashTimer: number;
  targetShipId: string;
  isIntercepted: boolean;
  interceptPoint: { x: number; y: number; z: number };
  coverSpot: { x: number; y: number; z: number };
  beamName: string;
}

export class BossRaidModeController {
  public isBossRaidActive: boolean = true;
  public tankShip: ShipEntity;
  public dpsShip: ShipEntity;
  public supportShip: ShipEntity;
  public bossShip: ShipEntity;
  public matchResult: 'in_progress' | 'victory' | 'defeat' = 'in_progress';
  public elapsedTime: number = 0;

  public readonly bossAnchor = { x: 0, y: 0, z: 110 };
  public bossHeading = Math.PI;
  /** Which way the Leviathan turns its open side: 1 for growing bearings, -1 for the other way, 0 for not at all. */
  public turnWay: number = 0;
  /** What its beams have set on fire. */
  public readonly ground = new BurningGround(this.bossAnchor);

  public targetedAttack: BossTargetedAttackState;
  public generators: ShieldGenerator[];
  public fire: ReactorFire | null = null;

  private timeSinceBreak: number = 0;
  private hitPower: number = 0;
  private fireTimer: number = RAID_TUNING.fire.firstDelay;
  private lastBeamTargetId: string | null = null;
  private turnSpeed: number = 0;
  /** The way round the boss that the autopilots go, so that they do not turn back into the fire. */
  private way: number = 1;
  /** Where the Tank autopilot wants to be. The Support gets behind that place in time. */
  private tankGoal: number | null = null;
  // Where the Dragoon autopilot is attacking from
  private dpsStation: { arc: ShieldArcKey; offset: number; radius: number } | null = null;

  constructor(
    tankShip: ShipEntity,
    dpsShip: ShipEntity,
    supportShip: ShipEntity,
    bossShip: ShipEntity
  ) {
    this.tankShip = tankShip;
    this.dpsShip = dpsShip;
    this.supportShip = supportShip;
    this.bossShip = bossShip;

    this.tankShip.raidRole = 'tank';
    this.dpsShip.raidRole = 'dps';
    this.supportShip.raidRole = 'support';
    this.bossShip.raidRole = 'boss';

    this.targetedAttack = {
      state: 'idle',
      cooldownTimer: RAID_TUNING.beam.firstDelay,
      chargeTimer: 0,
      maxChargeTime: RAID_TUNING.beam.chargeTime,
      impactFlashTimer: 0,
      targetShipId: supportShip.id,
      isIntercepted: false,
      interceptPoint: { ...supportShip.position },
      coverSpot: { x: tankShip.position.x, y: 0, z: tankShip.position.z - 28 },
      beamName: 'OBLITERATION BEAM',
    };

    this.supportShip.weapons.forEach((w) => {
      if (!w.isHealShield && !w.isHealHull) w.baseDamage = RAID_TUNING.support.phaserDamage;
    });
    this.generators = (Object.keys(ARC_BEARING) as ShieldArcKey[]).map((arc) => ({
      arc,
      ship: this.createGeneratorShip(arc),
      state: 'online',
      timer: 0,
    }));

    this.evaluateInterception();
  }

  public getPartyShips(): ShipEntity[] {
    return [this.tankShip, this.dpsShip, this.supportShip];
  }

  public getSurvivors(): ShipEntity[] {
    return this.getPartyShips().filter(isAlive);
  }

  /** The ship the Obliteration Beam is aimed at. */
  public get beamTarget(): ShipEntity {
    return this.getPartyShips().find((s) => s.id === this.targetedAttack.targetShipId) || this.supportShip;
  }

  /** 1 is normal strength. Grows while no generator gets broken. */
  public get beamPower(): number {
    const { powerGrace, powerGrowth } = RAID_TUNING.beam;
    return 1 + this.hitPower + Math.max(0, this.timeSinceBreak - powerGrace) * powerGrowth;
  }

  /** True once the crew has gone too long without breaking a generator. */
  public get isBeamGrowing(): boolean {
    return this.timeSinceBreak > RAID_TUNING.beam.powerGrace;
  }

  private createGeneratorShip(arc: ShieldArcKey): ShipEntity {
    const heading = this.sideBearing(arc);
    const none = () => ({ current: 0, max: 0 });
    return {
      id: `raid_generator_${arc}`,
      name: `${GENERATOR_NAMES[arc]} Shield Generator`,
      isPlayer: false,
      team: this.bossShip.team,
      faction: GENERATOR_CLASS.faction,
      shipClass: GENERATOR_CLASS,
      raidRole: 'generator',
      isMinion: true, // keeps the standard enemy AI and healing beams away from it
      position: { ...this.pointAround(heading, RAID_TUNING.generator.distance), y: 0 },
      rotation: { x: 0, y: heading, z: 0 },
      speed: 0,
      targetSpeed: 0,
      hull: GENERATOR_CLASS.maxHull,
      maxHull: GENERATOR_CLASS.maxHull,
      shields: { front: none(), starboard: none(), back: none(), port: none() },
      subsystems: { weapons: 100, shields: 100, engines: 100, auxiliary: 100 },
      power: { ...GENERATOR_CLASS.defaultPower },
      powerPreset: 'balanced',
      weapons: [],
      abilities: [],
      targetId: null,
      targetedSubsystem: null,
      isDestroyed: false,
    };
  }

  public update(delta: number, engine: SpaceCombatEngine): void {
    if (!this.isBossRaidActive || this.matchResult !== 'in_progress') return;

    this.elapsedTime += delta;

    // 1. Check Victory / Defeat conditions
    if (this.bossShip.isDestroyed || this.bossShip.hull <= 0) {
      this.bossShip.isDestroyed = true;
      this.matchResult = 'victory';
      this.targetedAttack.state = 'idle';
      engine.addLog(
        `The Omega Leviathan is destroyed after ${Math.round(this.elapsedTime)} s.`,
        'kill'
      );
      return;
    }

    // Losing your own ship is not the end: the app hands you the next survivor
    if (this.getSurvivors().length === 0) {
      this.matchResult = 'defeat';
      this.targetedAttack.state = 'idle';
      return;
    }

    // 2. Keep Boss strictly stationary & execute Boss AI
    this.updateGenerators(delta, engine);
    this.updateTurn(delta);
    this.updateBossAI(delta, engine);
    this.updateFire(delta, engine);
    this.ground.update(delta, this.getSurvivors()).forEach((ship) => engine.destroyShip(ship, `${ship.name} burned up.`));

    // 3. Execute Allied Party AI for non-player ships
    if (!this.tankShip.isPlayer && !this.tankShip.isDestroyed) {
      this.updateTankAI(delta, engine);
    }
    if (!this.dpsShip.isPlayer && !this.dpsShip.isDestroyed) {
      this.updateDpsAI(delta, engine);
    }
    if (!this.supportShip.isPlayer && !this.supportShip.isDestroyed) {
      this.updateSupportAI(delta, engine);
    }
  }

  /**
   * Evaluates whether the Vanguard Tank sits close enough to the line between the
   * Boss and the beam's target to intercept the Obliteration Beam.
   */
  public evaluateInterception(): boolean {
    const bossPos = this.bossShip.position;
    const tankPos = this.tankShip.position;
    const target = this.beamTarget;

    // Cover spot directly behind the Tank, away from the Boss
    const tankBearing = this.bearingOf(tankPos);
    const distBossToTank = this.distanceFromBoss(tankPos);
    this.targetedAttack.coverSpot = { ...this.pointAround(tankBearing, distBossToTank + 26), y: 0 };

    this.targetedAttack.isIntercepted = false;
    this.targetedAttack.interceptPoint = {
      x: target.position.x,
      y: target.position.y + 0.4,
      z: target.position.z,
    };

    if (!isAlive(this.tankShip) || !isAlive(target)) return false;

    // Aimed at the Tank itself, its bow takes the hit
    if (target.id === this.tankShip.id) {
      this.targetedAttack.isIntercepted = true;
      this.targetedAttack.interceptPoint = { ...this.pointAround(tankBearing, distBossToTank - 7.5), y: tankPos.y + 0.4 };
      return true;
    }

    const abX = target.position.x - bossPos.x;
    const abZ = target.position.z - bossPos.z;
    const abLen = Math.hypot(abX, abZ) || 1;
    const ux = abX / abLen;
    const uz = abZ / abLen;
    const along = (tankPos.x - bossPos.x) * ux + (tankPos.z - bossPos.z) * uz;
    const closestX = bossPos.x + ux * along;
    const closestZ = bossPos.z + uz * along;
    const perpDist = Math.hypot(tankPos.x - closestX, tankPos.z - closestZ);

    if (
      along > abLen * 0.05 &&
      along < abLen * 0.985 &&
      distBossToTank < abLen - 2.0 &&
      perpDist <= RAID_TUNING.beam.coverWidth
    ) {
      this.targetedAttack.isIntercepted = true;
      this.targetedAttack.interceptPoint = {
        x: closestX - ux * 7.5,
        y: tankPos.y + 0.4,
        z: closestZ - uz * 7.5,
      };
      return true;
    }

    return false;
  }

  // ---------------------------------------------------------------- Shield generators

  public damageGenerator(
    ship: ShipEntity,
    rawDamage: number,
    weaponType: string,
    shooter: ShipEntity,
    engine: SpaceCombatEngine,
    impactPos?: { x: number; y: number; z: number }
  ): void {
    const generator = this.generators.find((g) => g.ship.id === ship.id);
    if (!generator || generator.state !== 'online') return;

    const damage = rawDamage * (weaponType.includes('torpedo') ? 1 : RAID_TUNING.generator.lightWeaponShare);
    ship.hull = Math.max(0, ship.hull - damage);
    engine.createImpactSparks(impactPos || ship.position, '#67e8f9', 14, 'hull');
    soundManager.playHullImpact();
    engine.addLog(
      `${ship.name} took ${Math.round(damage)} damage (${Math.round(ship.hull)}/${ship.maxHull})`,
      'damage_hull',
      Math.round(damage),
      shooter.isPlayer ? 'player' : 'system'
    );
    if (ship.hull <= 0) this.breakGenerator(generator, shooter, engine);
  }

  private breakGenerator(generator: ShieldGenerator, shooter: ShipEntity, engine: SpaceCombatEngine): void {
    const { openTime } = RAID_TUNING.generator;
    generator.state = 'open';
    generator.timer = openTime;
    this.timeSinceBreak = 0;
    this.bossShip.shields[generator.arc].current = 0;
    delete this.bossShip.shieldTargets; // a shield transfer in progress would refill the open side
    const off = wrapAngle(this.sideBearing(generator.arc) - this.bearingOf(shooter.position));
    this.turnWay = Math.abs(off) > 0.05 ? Math.sign(off) : Math.random() < 0.5 ? 1 : -1;
    this.way = this.turnWay; // the crew goes the same way, and has time to turn its bows
    engine.destroyShip(
      generator.ship,
      `A side of the Leviathan has no shield for ${openTime} s. It turns that side away.`
    );
    if (engine.player.targetId === generator.ship.id) engine.player.targetId = this.bossShip.id;
  }

  private updateGenerators(delta: number, engine: SpaceCombatEngine): void {
    this.timeSinceBreak += delta;

    this.generators.forEach((g) => {
      if (g.state === 'online') return;
      const side = this.bossShip.shields[g.arc];
      g.timer -= delta;

      if (g.state === 'open') {
        side.current = 0;
        if (g.timer <= 0) {
          g.state = 'rebuilding';
          g.timer = RAID_TUNING.generator.rebuildTime;
          side.current = side.max;
          engine.addLog(`A shield side of the Leviathan is back.`, 'system');
        }
      } else if (g.timer <= 0) {
        g.state = 'online';
        g.timer = 0;
        g.ship.hull = g.ship.maxHull;
        g.ship.isDestroyed = false;
        engine.addLog(`${g.ship.name} rebuilt.`, 'system');
      }
    });
  }

  /** The open side that the Leviathan turns away, or is about to. */
  public get turningSide(): ShieldGenerator | undefined {
    return this.generators.filter((g) => g.state === 'open').sort((a, b) => b.timer - a.timer)[0];
  }

  /** How fast the Leviathan turns right now, in radians per second. */
  public get turnRate(): number {
    return this.turnSpeed;
  }

  /** Turns the open side away, and the generators with it. */
  private updateTurn(delta: number): void {
    const { delay, speed, push } = RAID_TUNING.turn;
    const open = this.turningSide;
    if (!open) this.turnWay = 0;
    const wanted = open && open.timer < RAID_TUNING.generator.openTime - delay ? this.turnWay * speed : 0;
    this.turnSpeed += clamp(wanted - this.turnSpeed, -push * delta, push * delta);
    if (this.turnSpeed === 0) return;
    this.bossHeading = wrapAngle(this.bossHeading + this.turnSpeed * delta);
    this.generators.forEach(({ arc, ship }) => {
      const heading = this.sideBearing(arc);
      Object.assign(ship.position, this.pointAround(heading, RAID_TUNING.generator.distance));
      ship.rotation.y = heading;
    });
  }

  // ---------------------------------------------------------------- Reactor fire

  private updateFire(delta: number, engine: SpaceCombatEngine): void {
    const { interval, repairsNeeded, startDamage, damageGrowth, maxDamage } = RAID_TUNING.fire;

    // Only the Support can put a fire out, so there are none without it
    if (!isAlive(this.supportShip)) {
      this.fire = null;
      return;
    }

    if (!this.fire) {
      this.fireTimer -= delta;
      if (this.fireTimer > 0) return;
      this.fireTimer = interval;
      const candidates = [this.tankShip, this.dpsShip].filter(isAlive);
      const victim = candidates[Math.floor(Math.random() * candidates.length)];
      if (!victim) return;
      this.fire = { shipId: victim.id, repairsLeft: repairsNeeded, burnTime: 0 };
      soundManager.playErrorAlert?.();
      engine.addLog(
        `${victim.name} is on fire. ${repairsNeeded} hull repairs put it out.`,
        'system'
      );
      return;
    }

    const ship = this.getPartyShips().find((s) => s.id === this.fire!.shipId)!;
    if (!isAlive(ship)) {
      this.fire = null;
      return;
    }

    this.fire.burnTime += delta;
    ship.hull = Math.max(0, ship.hull - Math.min(maxDamage, startDamage + damageGrowth * this.fire.burnTime) * delta);

    if (ship.hull <= 0) {
      this.fire = null;
      engine.destroyShip(ship, `${ship.name} burned up.`);
    }
  }

  /** Called by the engine for every hull repair on a party ship. */
  public onHullRepaired(ship: ShipEntity, engine: SpaceCombatEngine): void {
    if (this.fire?.shipId !== ship.id) return;
    this.fire.repairsLeft--;
    if (this.fire.repairsLeft > 0) return;
    this.fire = null;
    engine.addLog(`The fire on ${ship.name} is out.`, 'heal');
  }

  // ---------------------------------------------------------------- Boss

  private pickBeamTarget(): ShipEntity | null {
    const exposed = [this.supportShip, this.dpsShip].filter(isAlive);
    return (
      exposed.find((s) => s.id !== this.lastBeamTargetId) ||
      exposed[0] ||
      (isAlive(this.tankShip) ? this.tankShip : null)
    );
  }

  /** Who the beam goes for next, so that players can get into place before the lock-on. */
  public get nextBeamTarget(): ShipEntity | null {
    return this.upcomingBeamTarget(Infinity);
  }

  /** Who the beam is locked onto, or will be within the given number of seconds. */
  private upcomingBeamTarget(within: number): ShipEntity | null {
    const { state, cooldownTimer } = this.targetedAttack;
    if (state === 'charging') return this.beamTarget;
    return state === 'idle' && cooldownTimer < within ? this.pickBeamTarget() : null;
  }

  private updateBossAI(delta: number, engine: SpaceCombatEngine): void {
    // Anchor stationary Boss
    this.bossShip.position.x = this.bossAnchor.x;
    this.bossShip.position.y = this.bossAnchor.y;
    this.bossShip.position.z = this.bossAnchor.z;
    this.bossShip.rotation.y = this.bossHeading;
    this.bossShip.speed = 0;
    this.bossShip.targetSpeed = 0;
    this.bossShip.targetAngularVelocity = 0;

    // Equalize shields occasionally when one quadrant is depleted while others remain full
    const arcs = [
      this.bossShip.shields.front,
      this.bossShip.shields.starboard,
      this.bossShip.shields.back,
      this.bossShip.shields.port,
    ];
    const hasCriticalArc = arcs.some((a) => a.current < a.max * 0.2);
    const hasHealthyArc = arcs.some((a) => a.current > a.max * 0.65);
    const hasOpenSide = this.generators.some((g) => g.state === 'open');
    if (hasCriticalArc && hasHealthyArc && !hasOpenSide) {
      DirectionalShieldSystem.equalizeShields(this.bossShip.shields, this.bossShip);
    }

    // Standard Boss Attacks ONLY shoot the Tank ship (unless Tank is destroyed)
    let regularTarget: ShipEntity | null =
      !this.tankShip.isDestroyed && this.tankShip.hull > 0 ? this.tankShip : null;

    if (!regularTarget) {
      const livingOthers = [this.dpsShip, this.supportShip]
        .filter((s) => !s.isDestroyed && s.hull > 0)
        .sort(
          (a, b) =>
            Math.hypot(a.position.x - this.bossShip.position.x, a.position.z - this.bossShip.position.z) -
            Math.hypot(b.position.x - this.bossShip.position.x, b.position.z - this.bossShip.position.z)
        );
      regularTarget = livingOthers[0] || null;
    }

    if (regularTarget) {
      this.bossShip.targetId = regularTarget.id;
      const distToTarget = Math.hypot(
        regularTarget.position.x - this.bossShip.position.x,
        regularTarget.position.z - this.bossShip.position.z
      );
      this.bossShip.weapons.forEach((w, idx) => {
        if (w.currentCooldown <= 0 && distToTarget <= w.range) {
          engine.fireWeapon(this.bossShip, idx, regularTarget!);
        }
      });
    }

    // Obliteration Beam: a different ship each time, so the Tank has to move to block it
    if (this.targetedAttack.state === 'charging' && !isAlive(this.beamTarget)) {
      this.targetedAttack.state = 'idle';
      this.targetedAttack.cooldownTimer = 3;
    }

    if (this.targetedAttack.state === 'idle') {
      this.evaluateInterception();
      this.targetedAttack.cooldownTimer -= delta;
      const target = this.targetedAttack.cooldownTimer <= 0 ? this.pickBeamTarget() : null;
      if (target) {
        this.targetedAttack.state = 'charging';
        this.targetedAttack.chargeTimer = this.targetedAttack.maxChargeTime;
        this.targetedAttack.targetShipId = target.id;
        this.lastBeamTargetId = target.id;
        this.evaluateInterception();
        soundManager.playErrorAlert?.();
        engine.addLog(
          target.id === this.tankShip.id
            ? `The Leviathan aims its beam at ${target.name}.`
            : `The Leviathan aims its beam at ${target.name}.`,
          'system'
        );
      }
    } else if (this.targetedAttack.state === 'charging') {
      this.evaluateInterception();
      this.targetedAttack.chargeTimer -= delta;
      if (this.targetedAttack.chargeTimer <= 0) {
        this.executeObliterationBeam(engine);
      }
    } else if (this.targetedAttack.state === 'firing_flash') {
      this.evaluateInterception();
      this.targetedAttack.impactFlashTimer -= delta;
      if (this.targetedAttack.impactFlashTimer <= 0) {
        this.targetedAttack.state = 'idle';
        this.targetedAttack.cooldownTimer = RAID_TUNING.beam.cooldown;
      }
    }
  }

  private executeObliterationBeam(engine: SpaceCombatEngine): void {
    const { exposedDamage, blockedDamage, powerPerHit, powerPerBlock } = RAID_TUNING.beam;
    const target = this.beamTarget;
    const blocked = this.evaluateInterception();
    const victim = blocked ? this.tankShip : target;
    const damage = Math.round((blocked ? blockedDamage : exposedDamage) * this.beamPower);
    const color = blocked ? '#10b981' : '#ef4444';
    const impactPos = { ...this.targetedAttack.interceptPoint };
    const beamId = `boss_obliteration_${Date.now()}`;

    engine.beamEffects.push({
      id: beamId,
      shooterId: this.bossShip.id,
      targetId: victim.id,
      firingArc: 'broadside_360',
      sourcePos: { ...this.pointAround(this.bearingOf(victim.position), 14), y: this.bossShip.position.y + 0.5 },
      targetPos: impactPos,
      color,
      thickness: blocked ? 3.4 : 3.8,
      duration: 1.5,
      maxDuration: 1.5,
      style: 'obliteration',
    });
    engine.createImpactSparks(impactPos, color, blocked ? 24 : 30);

    // Its own damage type: shields and hull take it at full strength
    engine.applyDamage(this.bossShip, victim, damage, 'obliteration_beam', impactPos, 1.5, beamId);
    this.hitPower = Math.max(0, this.hitPower + (blocked ? -powerPerBlock : powerPerHit));
    this.ground.add(victim.position);
    engine.addLog(`The ground will burn where the beam struck. Get out of there.`, 'system');

    if (!blocked) {
      soundManager.playHullImpact();
      engine.addLog(
        `The beam hit ${target.name} for ${damage}.`,
        'damage_hull',
        damage,
        target.isPlayer ? 'enemy' : 'system'
      );
    } else if (target.id !== this.tankShip.id) {
      soundManager.playShieldHit();
      engine.addLog(
        `${this.tankShip.name} blocked the beam for ${target.name}.`,
        'ability',
        damage,
        'player'
      );
    }

    this.targetedAttack.state = 'firing_flash';
    this.targetedAttack.impactFlashTimer = 1.5;
  }

  // ---------------------------------------------------------------- Autopilots

  private bearingOf(p: { x: number; z: number }): number {
    return Math.atan2(p.x - this.bossAnchor.x, p.z - this.bossAnchor.z);
  }

  private distanceFromBoss(p: { x: number; z: number }): number {
    return Math.hypot(p.x - this.bossAnchor.x, p.z - this.bossAnchor.z);
  }

  /** Direction from the boss, in world space, that a shield side covers. */
  public sideBearing(arc: ShieldArcKey): number {
    return this.bossHeading + ARC_BEARING[arc];
  }

  private pointAround(bearing: number, radius: number): { x: number; z: number } {
    return {
      x: this.bossAnchor.x + Math.sin(bearing) * radius,
      z: this.bossAnchor.z + Math.cos(bearing) * radius,
    };
  }

  private setPower(ship: ShipEntity, preset: PowerPreset, engine: SpaceCombatEngine): void {
    if (ship.powerPreset !== preset) engine.setPowerPreset(ship, preset);
  }

  /**
   * Flies round the boss on a ring to a bearing, and turns its bow to `face` there. Ships turn first and only then
   * set off, or the heavy ones would slide into the boss. `among` makes it keep clear of the other ships.
   */
  private flyRound(ship: ShipEntity, goal: number, radius: number, { face, speed = 1, among }: { face?: number; speed?: number; among?: SpaceCombatEngine } = {}): void {
    const here = this.bearingOf(ship.position);
    const far = this.distanceFromBoss(ship.position);
    const off = wrapAngle(goal - here);
    const outward = radius - far;
    const drift = ShipFlightController.getFlightState(ship).linearVelocity;
    // How far it would still slide along the ring if it stopped its engines now
    const pace = (drift.x * Math.cos(here) - drift.z * Math.sin(here)) * Math.sign(off);
    const { grip, brake } = flightOf(ship.shipClass);
    const left = Math.abs(off) * far - pace / grip - (ship.speed * ship.speed) / (2 * brake);

    let heading = face ?? here + Math.PI;
    let push = 0;
    if (Math.abs(off) * far > 3) {
      heading = here + Math.sign(off) * (Math.PI / 2 - clamp(outward / 12, -0.9, 0.9));
      push = left > 0 ? clamp(left / 8, 0.4, 1) : 0;
    } else if (Math.abs(outward) > 8) {
      heading = here + (outward > 0 ? 0 : Math.PI);
      push = clamp(Math.abs(outward) / 25, 0.3, 0.6);
    }
    if (push && among) heading = ShipCollisionHandler.calculateShipAvoidanceHeading(ship, [among.player, ...among.enemies], heading, 8).adjustedHeading;

    const turn = wrapAngle(heading - ship.rotation.y);
    const most = (ship.shipClass.turnRate * Math.PI) / 180;
    ship.targetAngularVelocity = Math.abs(turn) > 0.04 ? clamp(turn * 2.5, -most, most) : 0;
    ship.targetSpeed = ship.shipClass.maxSpeed * speed * push * clamp((Math.cos(turn) - 0.35) / 0.4, 0, 1);
  }

  private updateTankAI(delta: number, engine: SpaceCombatEngine): void {
    const tank = this.tankShip;
    tank.targetId = this.bossShip.id;
    tank.waypoint = null;

    // Power management: use balanced (keeps weapons firing while regenerating shields) or full weapons when shields healthy
    const arcs = [tank.shields.front, tank.shields.starboard, tank.shields.back, tank.shields.port];
    const minArcRatio = Math.min(...arcs.map((a) => (a.max > 0 ? a.current / a.max : 1)));
    const mustBlock = this.targetedAttack.state === 'charging' && !this.targetedAttack.isIntercepted;
    this.setPower(tank, mustBlock ? 'engines' : minArcRatio < 0.65 ? 'balanced' : 'weapons', engine);

    // Defensive tank abilities
    if (minArcRatio < 0.45) {
      const rebal = tank.abilities.find((a) => a.id === 'shield_rebalance' && a.currentCooldown <= 0);
      if (rebal) {
        engine.useAbility(tank, 'shield_rebalance');
      } else {
        const distSh = tank.abilities.find((a) => a.id === 'distribute_shields' && a.currentCooldown <= 0);
        if (distSh) engine.useAbility(tank, 'distribute_shields');
      }
    }
    if (tank.hull < tank.maxHull * 0.78) {
      const haz = tank.abilities.find((a) => a.id === 'hazard_emitters' && a.currentCooldown <= 0);
      if (haz) engine.useAbility(tank, 'hazard_emitters');
    }

    const faw = tank.abilities.find((a) => a.id === 'fire_at_will' && a.currentCooldown <= 0);
    if (faw) engine.useAbility(tank, 'fire_at_will');

    // This ship turns so slowly that it has to know early where it goes, and stay with that. The others gather
    // behind the place it goes to, so it only has to come to a player.
    const here = this.bearingOf(tank.position);
    const { state, cooldownTimer } = this.targetedAttack;
    const ward = this.upcomingBeamTarget(6);
    const open = this.generators.find((g) => g.state === 'open' && g.timer > 5);
    let goal = this.tankGoal ?? here;
    let radius = 42;
    if (ward?.isPlayer && ward.id !== tank.id) {
      goal = this.bearingOf(ward.position);
      radius = clamp(this.distanceFromBoss(ward.position) - 12, 32, 42);
      if (Math.abs(wrapAngle(goal - here)) > 0.2) this.way = Math.sign(wrapAngle(goal - here));
    } else if (open && this.way === this.turnWay && (state === 'firing_flash' || (state === 'idle' && cooldownTimer > 5))) {
      // Follow the open side. Its guns reach all of it from a good way off the middle.
      const off = wrapAngle(this.sideBearing(open.arc) - goal) * this.turnWay;
      if (off > 0.6) goal += Math.min(off - 0.3, Math.max(0, 0.9 - Math.abs(wrapAngle(goal - here)))) * this.turnWay;
    }
    goal = this.tankGoal = this.ground.clearBearing(goal, radius, this.way);
    if (state === 'charging') {
      // Turn the bow to where it will fly on to when the ground burns here
      const next = this.ground.clearBearing(here, radius, open ? this.turnWay : this.way, 4, tank.position);
      this.way = Math.sign(wrapAngle(next - here)) || this.way;
    }
    // It keeps a flank to the Leviathan, ready to fly on, until that side is worn out
    const flank = this.way > 0 ? tank.shields.starboard : tank.shields.port;
    const flanking = flank.current > flank.max * 0.25;
    this.flyRound(tank, goal, radius, {
      face: flanking ? here + (this.way * Math.PI) / 2 : undefined,
      speed: mustBlock || this.ground.laneAt(tank.position) ? 1.4 : 0.8,
    });

    // Fire Tank weapons at Boss
    const distToBoss = Math.hypot(
      this.bossShip.position.x - tank.position.x,
      this.bossShip.position.z - tank.position.z
    );
    tank.weapons.forEach((w, idx) => {
      if (w.currentCooldown <= 0 && distToBoss <= w.range) {
        if (SpaceCombatEngine.isInFiringArc(tank.position, tank.rotation.y, this.bossShip.position, w.firingArc, w)) {
          engine.fireWeapon(tank, idx, this.bossShip);
        }
      }
    });
  }

  private updateDpsAI(delta: number, engine: SpaceCombatEngine): void {
    const dps = this.dpsShip;
    const plasma = dps.weapons.find((w) => w.isTorpedo);
    const phaserIdx = dps.weapons.findIndex((w) => !w.isTorpedo);
    const charge = dps.plasmaCharge;
    dps.waypoint = null;

    const here = this.bearingOf(dps.position);
    const inLane = !!this.ground.laneAt(dps.position);
    const { tankShip } = this;
    // Where the Tank is, or will be in a moment
    const home = !isAlive(tankShip) ? here : tankShip.isPlayer ? this.bearingOf(tankShip.position) : this.tankGoal ?? this.bearingOf(tankShip.position);

    // Next in line for the beam: finish the shot and run for the Tank's cover
    const beamTarget = this.upcomingBeamTarget(5);
    if (beamTarget?.id === dps.id && isAlive(tankShip) && !(charge?.isCharging && this.targetedAttack.state === 'idle')) {
      if (charge?.isCharging) engine.releasePlasmaCharge(dps, this.bossShip);
      this.setPower(dps, 'engines', engine);
      // Beside the Support that hides there. A human Tank gets the last stretch left to it and has to move across to block.
      const gap = tankShip.isPlayer ? 0.6 : 0.17;
      const radius = Math.max(tankShip.isPlayer ? 0 : 42, this.distanceFromBoss(tankShip.position)) + 20;
      const offset = wrapAngle(here - home);
      const inPlace = Math.abs(offset) < gap * 1.3 && this.distanceFromBoss(dps.position) > radius - 10 && !inLane;
      this.flyRound(dps, inPlace ? here : this.ground.clearBearing(home + (offset < 0 ? -gap : gap), radius, this.way, 2), radius, { speed: 1.4, among: engine });
      this.dpsStation = null;
      return;
    }

    // Shoot into an open side, otherwise break the generator closest to the Tank's cover
    const open = this.generators.find((g) => g.state === 'open' && g.timer > 3);
    const sideAngle = (g: ShieldGenerator) => Math.abs(wrapAngle(this.sideBearing(g.arc) - home));
    const online = this.generators
      .filter((g) => g.state === 'online')
      .sort((a, b) => sideAngle(a) - sideAngle(b));
    // Finish the one it has started on
    const side = open || online.find((g) => g.arc === this.dpsStation?.arc) || online[0];
    const target = open || !side ? this.bossShip : side.ship;
    dps.targetId = target.id;

    // Shift position on that side after every shot
    const arc = side ? side.arc : 'front';
    if (!this.dpsStation || this.dpsStation.arc !== arc) this.dpsStation = this.newStation(arc);
    this.setPower(dps, 'weapons', engine); // the plasma only reloads with power in the weapons

    const aim = Math.atan2(target.position.x - dps.position.x, target.position.z - dps.position.z);
    const aimError = Math.abs(wrapAngle(aim - dps.rotation.y));
    const far = this.distanceFromBoss(dps.position);
    // Anywhere on this side will do for a shot, but not in the fire
    const hasShot = Math.abs(wrapAngle(this.sideBearing(arc) - here)) < 0.7 && far > 40 && far < 90 && !inLane;
    if (charge?.isCharging || (hasShot && plasma && plasma.currentCooldown < 0.8)) {
      this.flyRound(dps, here, far, { face: aim });
    } else {
      const { offset, radius } = this.dpsStation;
      this.flyRound(dps, this.ground.clearBearing(this.sideBearing(arc) + offset, radius, this.way, 2), radius, { face: aim, speed: 1.2, among: engine });
    }

    if (phaserIdx >= 0 && dps.weapons[phaserIdx].currentCooldown <= 0) engine.fireWeapon(dps, phaserIdx, target);

    if (charge?.isCharging) {
      if ((charge.chargeTime >= 1.5 && aimError < 0.2) || charge.chargeTime >= 1.85) {
        engine.releasePlasmaCharge(dps, target);
        this.dpsStation = this.newStation(arc);
      }
    } else if (hasShot && aimError < 0.5 && plasma && plasma.currentCooldown <= 0) {
      engine.startPlasmaCharge(dps);
    }
  }

  /** A spot to shoot one side of the boss from, clear of the Tank and the Support behind it. */
  private newStation(arc: ShieldArcKey) {
    const radius = 55 + Math.random() * 20;
    const tankBearing = this.bearingOf(this.tankShip.position);
    const tankOffset = wrapAngle(tankBearing - this.sideBearing(arc));
    if (!isAlive(this.tankShip) || Math.abs(tankOffset) > 1.1) {
      return { arc, offset: (Math.random() - 0.5) * 0.8, radius };
    }
    // Stay on the side of the Tank it is already on, unless that leaves no room on this side of the boss
    let side = wrapAngle(this.bearingOf(this.dpsShip.position) - tankBearing) < 0 ? -1 : 1;
    if (side * tankOffset > 0.3) side = -side;
    return { arc, offset: clamp(tankOffset + side * (0.4 + Math.random() * 0.2), -0.65, 0.65), radius };
  }

  private updateSupportAI(delta: number, engine: SpaceCombatEngine): void {
    const sup = this.supportShip;
    sup.waypoint = null;

    // Keep reactor on 'weapons' (2.0x heal beam reload speed) unless Support's own shields are below 40%, in which case use 'balanced' (1.0x reload + regen). Never use 'shields' (0% weapons freezes beam cooldowns!).
    const supShieldCur =
      sup.shields.front.current +
      sup.shields.starboard.current +
      sup.shields.back.current +
      sup.shields.port.current;
    const supShieldMax = Math.max(
      1,
      sup.shields.front.max + sup.shields.starboard.max + sup.shields.back.max + sup.shields.port.max
    );
    const desiredSupportPower: PowerPreset = supShieldCur / supShieldMax < 0.4 ? 'balanced' : 'weapons';
    if (sup.powerPreset !== desiredSupportPower) {
      engine.setPowerPreset(sup, desiredSupportPower);
    }

    // Position Support safely behind Tank (~26m behind Tank away from Boss), or behind the place it goes to
    const { tankShip } = this;
    const led = isAlive(tankShip);
    const behind = led ? Math.max(tankShip.isPlayer ? 0 : 42, this.distanceFromBoss(tankShip.position)) + 26 : 75;
    const shelter = this.bearingOf((led ? tankShip : sup).position);
    const spot = this.ground.clearBearing(led && !tankShip.isPlayer ? this.tankGoal ?? shelter : shelter, behind, this.way, 2);
    this.flyRound(sup, spot, behind);

    const livingAllies = this.getPartyShips().filter((s) => !s.isDestroyed && s.hull > 0);
    const getShieldMetrics = (s: ShipEntity) => {
      const arcs = [s.shields.front, s.shields.starboard, s.shields.back, s.shields.port];
      const cur = arcs.reduce((sum, a) => sum + a.current, 0);
      const max = Math.max(1, arcs.reduce((sum, a) => sum + a.max, 0));
      const minArc = Math.min(...arcs.map((a) => (a.max > 0 ? a.current / a.max : 1)));
      return { totalRatio: cur / max, minArcRatio: minArc };
    };

    // 1. Shield Transfer Beam (prioritize lowest in-range shield ratio or damaged arc, favoring player when equally hurt)
    const shieldBeamIdx = sup.weapons.findIndex((w) => w.isHealShield || w.type === 'shield_transfer_beam');
    if (shieldBeamIdx >= 0 && sup.weapons[shieldBeamIdx].currentCooldown <= 0) {
      const beamRange = sup.weapons[shieldBeamIdx].range || 220;
      const shieldCandidates = livingAllies
        .filter((a) => Math.hypot(a.position.x - sup.position.x, a.position.z - sup.position.z) <= beamRange)
        .filter((a) => {
          const m = getShieldMetrics(a);
          return m.totalRatio < 0.99 || m.minArcRatio < 0.95;
        })
        .sort((a, b) => {
          const mA = getShieldMetrics(a);
          const mB = getShieldMetrics(b);
          const scoreA = Math.min(mA.totalRatio, mA.minArcRatio + 0.12);
          const scoreB = Math.min(mB.totalRatio, mB.minArcRatio + 0.12);
          if (Math.abs(scoreA - scoreB) > 0.05) return scoreA - scoreB;
          if (a.isPlayer && !b.isPlayer) return -1;
          if (b.isPlayer && !a.isPlayer) return 1;
          return 0;
        });

      const shieldTarget = shieldCandidates[0];
      if (shieldTarget) {
        sup.targetId = shieldTarget.id;
        engine.fireWeapon(sup, shieldBeamIdx, shieldTarget);
      }
    }

    // 2. Nanite Hull Repair Beam (a burning ship first, then lowest in-range hull ratio, favoring player when close)
    const hullBeamIdx = sup.weapons.findIndex((w) => w.isHealHull || w.type === 'hull_repair_beam');
    if (hullBeamIdx >= 0 && sup.weapons[hullBeamIdx].currentCooldown <= 0) {
      const beamRange = sup.weapons[hullBeamIdx].range || 220;
      const hullCandidates = livingAllies
        .filter((a) => Math.hypot(a.position.x - sup.position.x, a.position.z - sup.position.z) <= beamRange)
        .filter((a) => a.hull < a.maxHull * 0.99 || a.id === this.fire?.shipId)
        .sort((a, b) => {
          if (a.id === this.fire?.shipId) return -1;
          if (b.id === this.fire?.shipId) return 1;
          const ratioA = a.hull / Math.max(1, a.maxHull);
          const ratioB = b.hull / Math.max(1, b.maxHull);
          if (Math.abs(ratioA - ratioB) > 0.05) return ratioA - ratioB;
          if (a.isPlayer && !b.isPlayer) return -1;
          if (b.isPlayer && !a.isPlayer) return 1;
          return 0;
        });

      const hullTarget = hullCandidates[0];
      if (hullTarget) {
        sup.targetId = hullTarget.id;
        engine.fireWeapon(sup, hullBeamIdx, hullTarget);
      }
    }

    // 3. [Q] Aegis Restoration Wave when any ally drops below 88% hull or 82% shields
    const needsAoERestore = livingAllies.some((a) => {
      const m = getShieldMetrics(a);
      return a.hull < a.maxHull * 0.88 || m.totalRatio < 0.82 || m.minArcRatio < 0.45;
    });
    if (needsAoERestore) {
      const aegis = sup.abilities.find((a) => a.id === 'aegis_restoration_pulse' && a.currentCooldown <= 0);
      if (aegis) {
        engine.useAbility(sup, 'aegis_restoration_pulse');
      }
    }

    // 4. Defensive Light Phaser on Boss when in range
    const defenseIdx = sup.weapons.findIndex((w) => !w.isHealShield && !w.isHealHull);
    if (defenseIdx >= 0 && sup.weapons[defenseIdx].currentCooldown <= 0) {
      const dBoss = Math.hypot(this.bossShip.position.x - sup.position.x, this.bossShip.position.z - sup.position.z);
      if (dBoss <= sup.weapons[defenseIdx].range) {
        engine.fireWeapon(sup, defenseIdx, this.bossShip);
      }
    }
  }
}
