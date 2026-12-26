import type { MobState } from './game/zone/zoneShips';
import type { Craft } from './game/war/craft';
import type { Bow } from './game/war/missiles';
import type { Drive } from './game/flight';
import type { Recharge } from './game/shieldRecharge';

import { MinionHealth } from './game/MinionHealth';

export type ShieldArcKey = 'front' | 'starboard' | 'back' | 'port';

export interface ShieldArcs {
  front: { current: number; max: number };
  starboard: { current: number; max: number };
  back: { current: number; max: number };
  port: { current: number; max: number };
}

export type PowerPreset = 'balanced' | 'weapons' | 'shields' | 'engines' | 'auxiliary';

export interface PowerLevels {
  weapons: number; // 25-100
  shields: number; // 25-100
  engines: number; // 25-100
  auxiliary: number; // 25-100
}

export type SubsystemType = 'weapons' | 'shields' | 'engines' | 'auxiliary';

export interface SubsystemStatus {
  weapons: number; // 0 - 100%
  shields: number;
  engines: number;
  auxiliary: number;
}

export type Faction = 'federation' | 'klingon' | 'romulan' | 'borg' | 'pirate' | 'cinder';

export type WeaponType =
  | 'phaser_beam'
  | 'disruptor_beam'
  | 'plasma_beam'
  | 'photon_torpedo'
  | 'quantum_torpedo'
  | 'heavy_cannon'
  | 'shield_transfer_beam'
  | 'hull_repair_beam'
  | 'stall_torpedo'
  | 'jam_torpedo'
  | 'drain_torpedo';

export type FiringArc =
  | 'forward_15'
  | 'forward_30'
  | 'forward_45'
  | 'forward_90'
  | 'forward_120'
  | 'forward_180'
  | 'forward_250'
  | 'port_45'
  | 'port_90'
  | 'port_180'
  | 'starboard_45'
  | 'starboard_90'
  | 'starboard_180'
  | 'broadside_port'
  | 'broadside_starboard'
  | 'aft_45'
  | 'aft_90'
  | 'aft_180'
  | 'aft_250'
  | 'broadside'
  | 'broadside_360'
  /** The arc of one gun of a ship in Haven Reach, given by its angles alone. */
  | `mount_${string}`;

export interface Weapon {
  id: string;
  name: string;
  type: WeaponType;
  firingArc: FiringArc;
  baseDamage: number;
  cooldown: number; // seconds
  currentCooldown: number; // seconds remaining
  energyCost: number;
  range: number; // unit distance
  color: string;
  isTorpedo: boolean;
  isPulse?: boolean;
  pulseCount?: number;
  /** Seconds between the rounds of a burst, 0.08 if left out. */
  pulseGap?: number;
  thickness?: number;
  soundName: string;
  localFacingAngle?: number;
  arcAngleDegrees?: number;
  isHealShield?: boolean;
  isHealHull?: boolean;
  /** A slow torpedo that follows its target: metres per second, degrees per second, seconds. */
  guided?: { speed: number; turn: number; life: number };
  /** A torpedo that is aimed and fired like a gun, and knocks out this part when it hits the hull. */
  disables?: 'engines' | 'weapons' | 'shields';
  /** What it does to a shield and to a bare hull, as shares of `baseDamage`. Everything in full if left out. */
  against?: { shield: number; hull: number };
  /** Where a gun sits on the hull, and what is drawn there (weaponModels.ts). A broadside has the same gun on the right side as well. Other ships have theirs in the model already. */
  mountAt?: [number, number, number];
  /** Missiles that fly in a bow around the target (war/missiles.ts): metres per second, how many leave at once, and how close is too close. */
  bends?: { speed: number; shots: number; least: number };
  model?: string;
}

/** Models of the war, each in the colours of either side. */
export type WarModel =
  | 'war_miner' | 'war_builder' | 'war_tender' | 'war_frigate' | 'war_flak' | 'war_cruiser' | 'war_bombard' | 'war_battleship'
  | 'war_drone' | 'war_command' | 'war_refinery' | 'war_shipyard' | 'war_drydock' | 'war_lab' | 'war_turret';

export type ModelType =
  | 'dreadnought'
  | 'interceptor'
  | 'kestrel'
  | 'halberd'
  | 'corona'
  | 'skipjack'
  | 'osprey'
  | 'mason'
  | 'magpie'
  | 'harrow'
  | 'rampart'
  | 'aegis'
  | 'shield_breaker'
  | 'carrier'
  | 'micro_recon'
  | 'infrared_furtive'
  | 'cruiser'
  | 'escort'
  | 'science'
  | 'warbird'
  | 'bird_of_prey'
  | 'cube'
  | 'sphere'
  | 'station'
  | 'support'
  | 'boss_leviathan'
  | 'shield_generator'
  | 'mob_ray'
  | 'mob_skiff'
  | 'mob_leader'
  | 'mob_hauler'
  | 'mob_mender'
  | 'mob_jelly'
  | 'mob_colossus'
  | 'raid_bulwark'
  | 'raid_vesper'
  | 'raid_javelin'
  | 'raid_mote'
  | 'boss_caldrith'
  | 'boss_ondrith'
  | 'raid_echo'
  | WarModel;

export type CarrierDesignId =
  | 'transtellar'
  | 'fortress'
  | 'stealth'
  | 'solaris'
  | 'hyperion_ring'
  | 'vortex_hive'
  | 'celestial_forge'
  | 'chronos_phantom';

export interface CarrierDesignInfo {
  id: CarrierDesignId;
  name: string;
  subtitle: string;
  description: string;
  badge: string;
  badgeColor: string;
  accentColor: string;
  launchType: string;
  features: string[];
}

export interface ShipClass {
  id: string;
  name: string;
  faction: Faction;
  description: string;
  maxHull: number;
  maxShieldPerArc: number;
  turnRate: number; // deg/sec
  /** How quickly it starts and stops turning, and how little it slides. 1 is a heavy warship. */
  maxSpeed: number; // units/sec
  acceleration: number;
  mass?: number;
  weaponSlots: Weapon[];
  modelType: ModelType;
  defaultPower: PowerLevels;
  carrierDesign?: CarrierDesignId;
}

export interface Ability {
  id: string;
  name: string;
  description: string;
  category: 'tactical' | 'engineering' | 'science';
  cooldown: number; // seconds
  currentCooldown: number;
  duration?: number; // duration if active
  activeTimer?: number;
  powerCost: number;
  iconName: string;
}

export interface ShipEntity {
  /** Flies as with balanced power although it has no power controller. */
  evenPower?: boolean;
  id: string;
  name: string;
  isPlayer: boolean;
  faction: Faction;
  shipClass: ShipClass;
  carrierDesign?: CarrierDesignId;
  
  // 3D Transform
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number }; // Euler angles in rads
  velocity?: { x: number; y: number; z: number };
  speed: number;
  targetSpeed: number;
  angularVelocity?: number;
  targetAngularVelocity?: number;
  
  // Health & Defense
  hull: number;
  maxHull: number;
  shields: ShieldArcs;
  shieldTargets?: Record<ShieldArcKey, number>;
  
  // Subsystems
  subsystems: SubsystemStatus;
  power: PowerLevels;
  powerPreset: PowerPreset;
  powerController?: any;
  
  // Combat
  weapons: Weapon[];
  /** Counts up when the weapons were changed in flight, so that the view builds the ship again. */
  refits?: number;
  abilities: Ability[];
  targetId: string | null;
  targetedSubsystem: SubsystemType | null;
  
  // Status flags
  isDestroyed: boolean;
  is_lockable?: boolean;
  isLockable?: boolean;
  team?: Team;
  isMinion?: boolean;
  minionHealth?: MinionHealth;
  shieldsDistributedRecently?: boolean;
  beamFireAtWillTimer?: number;
  highYieldTimer?: number;
  hazardActiveTimer?: number;
  waypoint?: { x: number; z: number } | null;
  /** Which shield side recharges, see game/shieldRecharge.ts. */
  recharge?: Recharge;
  reloadRate?: number;
  engineColour?: string;
  rechargeRate?: number;
  /** Seconds of reduced thrust from a concussion missile. */
  concussion?: number;
  /** Set when the engine is not the usual one. */
  drive?: Drive;

  // Hangar Economy & Drone Swarm State
  hangarState?: HangarState;

  // Plasma Charge Mechanics & Dragoon Overheat Status
  plasmaCharge?: PlasmaChargeState;
  hardpointOverheatTimer?: number;

  // MMO Boss Raid Role
  raidRole?: 'tank' | 'dps' | 'support' | 'boss' | 'generator';
  /** Its shield plates are gold in front and behind, violet left and right, see singingStorm/. */
  twoTone?: boolean;

  /** Set on the common mobs of the hunting zone and of the camps in the war. */
  mob?: MobState;
  /** Set on everything in the war but the heroes: ships and stations of the two fleets, and the wild ones. */
  craft?: Craft;
}

export interface DroneStatus {
  id: string;
  hp: number; // Max 160 HP
  maxHp: number; // 160 HP
  state: 'docked' | 'active' | 'rebuilding';
  rebuildTimer?: number; // 8.0s base countdown
  entityId?: string; // Active entity ID in combat engine
  fuseTimer?: number; // 1.2s fusion core overload timer
  isDetonating?: boolean;
}

export interface HangarState {
  drones: DroneStatus[]; // 6 drone slots
  swarmWaypoint: { x: number; z: number } | null;
  targetEntityId?: string | null;
  isRecalled: boolean;
  launchCooldown: number; // 0.8s launch interval
}

export interface PlasmaChargeState {
  isCharging: boolean;
  chargeTime: number; // Seconds held (0.0s to 2.0s)
  minChargeTime: number; // 0.0s
  maxChargeTime: number; // 1.8s
  overchargeThreshold: number; // 2.0s
  selfDamageAmount: number; // 0.20 (20% hull)
}

/** Wild are the camps of the war, who fight both sides. */
export type Team = 'alpha' | 'beta' | 'wild';

export interface InertialMine {
  id: string;
  name: string;
  ownerId: string;
  team?: Team;
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  targetPoint?: { x: number; z: number } | null;
  speed?: number;
  maxSpeed?: number;
  accel?: number;
  radius: number; // 2.5m physical Area3D collider radius for skillshots
  hazardRadius: number; // 30.0m proximity hazard radius
  is_lockable: boolean; // false
  isLockable: boolean; // false
  isDestroyed?: boolean;
  damage: number; // 800 base kinetic damage
  armingTimer: number; // 1.2s arming phase
  isArmed: boolean;
  lifetime: number; // 12.0s armed duration
  invulnerableTimer?: number;
  health: number; // 150 HP for skillshot interception
  maxHealth: number;
  color?: string;
}

export type ZoningOrdnance = InertialMine;

export interface Asteroid {
  id: string;
  position: { x: number; y: number; z: number };
  radius: number;
  health?: number;
  maxHealth?: number;
  mass?: number;
  /** Ships glide along it and keep their throttle instead of scraping to a halt. */
  smooth?: boolean;
  /** Shots stop this far from its middle, if that is not the usual distance. */
  cover?: number;
}

export interface Projectile {
  id: string;
  ownerId: string;
  targetId: string | null;
  weaponType: WeaponType;
  position: { x: number; y: number; z: number };
  velocity: { x: number; y: number; z: number };
  damage: number;
  isTorpedo: boolean;
  isPulse?: boolean;
  launchDelay?: number;
  hasLaunched?: boolean;
  weaponIndex?: number;
  firingArc?: FiringArc;
  color: string;
  lifetime: number; // remaining seconds
  targetPosition?: { x: number; y: number; z: number };
  radius?: number;
  scale?: number;
  /** Follows its target, turning at most this many radians per second. */
  homing?: number;
  /** Leans towards a side of its target that has no shield. */
  seeksGap?: boolean;
  /** The map moves it and says whom it hits. */
  own?: boolean;
  /** Flies straight on and hits the first enemy in its way, whoever that is. */
  straight?: boolean;
  /** The way of a missile, how much of it is done, and where its target was last. */
  bow?: Bow & { at: number; goal: { x: number; z: number }; edge: number };
}

export interface BeamEffect {
  id: string;
  shooterId?: string;
  targetId?: string;
  weaponIndex?: number;
  firingArc?: FiringArc;
  sourcePos: { x: number; y: number; z: number };
  targetPos: { x: number; y: number; z: number };
  color: string;
  thickness?: number;
  duration: number; // remaining seconds
  maxDuration: number;
  style?: BeamStyle; // look of the beam, phaser if left out
  /** Always reaches its target, whatever is in between. */
  direct?: boolean;
}

export type BeamStyle = 'phaser' | 'disruptor' | 'repair' | 'shield' | 'siphon' | 'obliteration';

export interface ShieldImpactEffect {
  id: string;
  shipId: string;
  position: { x: number; y: number; z: number };
  arc: ShieldArcKey;
  intensity: number;
  duration: number;
  beamId?: string;
}

type EffectPosition = { x: number; y: number; z: number };

/** Something that happened once and should be seen. The engine reports it, src/fx/CombatEffects.ts draws it. */
export type EffectEvent =
  | { kind: 'sparks'; position: EffectPosition; color: string; count: number; surface: 'energy' | 'hull' | 'rock' }
  | { kind: 'mend'; position: EffectPosition; color: string }
  | { kind: 'explosion'; position: EffectPosition; size: number; shipId?: string; rock?: boolean }
  | { kind: 'mine'; position: EffectPosition; radius: number }
  | { kind: 'burst'; shipId: string }
  /** A jump drive winds up, `share` of it is done. */
  | { kind: 'jumpCharge'; shipId: string; share: number }
  | { kind: 'jumpBroken'; shipId: string }
  | { kind: 'healWave'; position: EffectPosition; radius: number }
  | { kind: 'bloom'; position: EffectPosition; color: string; size: number }
  | { kind: 'strike'; shape: 'lane' | 'circle'; position: EffectPosition; angle: number; length: number; width: number; color: string }
  | { kind: 'warpIn'; position: EffectPosition; color: string }
  | { kind: 'levelUp'; shipId: string };

export interface CombatLogEntry {
  id: string;
  timestamp: string;
  text: string;
  type: 'damage_shield' | 'damage_hull' | 'heal' | 'ability' | 'system' | 'kill' | 'power_shunt';
  value?: number;
  source?: 'player' | 'enemy' | 'system';
}

export interface Mission {
  id: string;
  title: string;
  description: string;
  difficulty: 'Cadet' | 'Lieutenant' | 'Commander' | 'Admiral';
  objectives: string[];
  enemies: { shipClassId: string; count: number; namePrefix: string }[];
  hasStation?: boolean;
  isSiegeMode?: boolean;
  isBossRaidMode?: boolean;
  isHuntingZone?: boolean;
  /** The arena for trying out fights. */
  isCombatTest?: boolean;
  isShipyard?: boolean;
  /** Two computer fleets at war, and one ship that the player flies. */
  isWar?: boolean;
  /** A raid with rules and screens of its own. */
  raid?: 'hollowSun' | 'singingStorm';
  /** One cruiser against an equal one. */
  isDuel?: boolean;
}
