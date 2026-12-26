/** Builds the ships that fly in the hunting zone. */
import type { ShieldArcKey, ShipClass, ShipEntity } from '../../types';
import { PLAYABLE_SHIP_ARCHETYPES } from '../ShipArchetypeDefinitions';
import { isGun } from '../shipGuns';
import { getShipAbilities } from '../shipPresets';
import { MobDef, MOBS, Camp, MobKind, ZONE_TUNING, ZoneShip } from './zoneData';
import type { Link } from './menders';
import type { Module } from './modules';
import { isDown, PartState, wholeParts } from './parts';
import { SIDES } from '../shieldRecharge';
import type { ZoneProgress } from './zoneProgress';

export interface MobCast {
  name: string;
  shape: 'lane' | 'circle';
  x: number;
  z: number;
  angle: number;
  length: number;
  width: number;
  color: string;
  left: number;
  total: number;
  /** Damage that reached the hull of a siege ship from the sides or behind since it began. Enough of it breaks the shot. */
  hurt: number;
  /** The second shot of a loaded ship. */
  again?: boolean;
  /** Instead of the damage that its `def` gives. */
  damage?: number;
}

export interface MobState {
  kind: MobKind;
  def: MobDef;
  camp: Camp;
  level: number;
  home: { x: number; z: number };
  mode: 'idle' | 'fight' | 'return' | 'dead';
  /** Seconds left of what it is doing: resting or being gone. */
  timer: number;
  goal: { x: number; z: number };
  /** Damage done by each ship. */
  threat: Map<string, number>;
  /** Ship it is after. */
  prey: string | null;
  side: 1 | -1;
  /** Seconds that it has been where the prey cannot shoot. */
  behind: number;
  attackIn: number;
  castIn: number;
  /** Seconds that it is still wide open for, see burnOut(). A siege ship cools down for as long. */
  vent: number;
  /** A rare one, see ZONE_TUNING.loaded. */
  loaded: boolean;
  /** The player was told about it. */
  seen: boolean;
  /** The line through which a Mender Drone repairs, see menders.ts. */
  link: Link | null;
  /** An attack run that is under way: metres left, whom it hit and whom it was meant for. */
  run: { angle: number; left: number; at: string } | null;
  /** What was knocked out, see parts.ts. */
  parts: PartState;
  /** What its four sides had left when it burnt out. */
  kept: number[];
  /** When it made its last one, and when it was last hurt. */
  ran: number;
  hurtAt: number;
  /** Seconds since it warped in. */
  age: number;
  cast: MobCast | null;
}

// Without a power controller these give every power multiplier the value 1
const EVEN_POWER = { weapons: 44.44, shields: 45, engines: 62.5, auxiliary: 43 };
const arcs = (max: number) => ({
  front: { current: max, max }, starboard: { current: max, max }, back: { current: max, max }, port: { current: max, max },
});

export const defenceAt = (level: number) => 1 + ZONE_TUNING.player.defence * (level - 1);
export const damageAt = (level: number) => 1 + ZONE_TUNING.player.damage * (level - 1);

/** The ship class of a pilot, with the flight values that it has in every map. */
export const classOf = (setup: ZoneShip): ShipClass => PLAYABLE_SHIP_ARCHETYPES[setup.classId as keyof typeof PLAYABLE_SHIP_ARCHETYPES] as ShipClass;

export function buildPilotShip(id: string, name: string, setup: ZoneShip, isPlayer: boolean): ShipEntity {
  const base = classOf(setup);
  const slots = base.weaponSlots.filter((w) => !setup.fitted || !isGun(w)).map((w) => ({ ...w, range: setup.ranges, ...setup.weapons[w.id] }));
  const shipClass: ShipClass = {
    ...base,
    name: setup.title,
    maxHull: setup.hull,
    maxShieldPerArc: setup.shield,
    weaponSlots: [...slots, ...(setup.fitted ?? [])],
  };
  const abilities = getShipAbilities(base);
  const own = [setup.special.ability, setup.classId === 'vanguard_brawler' ? 'distribute_shields' : '']
    .flatMap((ability) => abilities.filter((a) => a.id === ability))
    .map((a) => ({ ...a, currentCooldown: 0, cooldown: a.id === setup.special.ability ? setup.special.cooldown : 10 }));
  return {
    id,
    name,
    isPlayer,
    team: 'alpha',
    faction: 'federation',
    shipClass,
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    speed: 0,
    targetSpeed: 0,
    hull: setup.hull,
    maxHull: setup.hull,
    shields: arcs(setup.shield),
    subsystems: { weapons: 100, shields: 100, engines: 100, auxiliary: 100 },
    power: { ...EVEN_POWER },
    powerPreset: 'balanced',
    evenPower: true,
    weapons: shipClass.weaponSlots.map((w) => ({ ...w, currentCooldown: 0 })),
    abilities: own,
    targetId: null,
    targetedSubsystem: null,
    isDestroyed: false,
    // Holding a full charge is allowed here, it does not blow up
    plasmaCharge: { isCharging: false, chargeTime: 0, minChargeTime: 0, maxChargeTime: 1.5, overchargeThreshold: 1e9, selfDamageAmount: 0 },
  };
}

export const shieldAt = (level: number) => 1 + ZONE_TUNING.player.shield * (level - 1);

/** Sets a ship's strength for its level, its shield and its weave. `heal` also makes it whole. */
export function strengthen(ship: ShipEntity, setup: ZoneShip, level: number, heal: boolean, sides?: Module['sides'], tough = 1) {
  const hull = Math.round(setup.hull * defenceAt(level) * tough);
  ship.hull = heal ? hull : Math.min(hull, (ship.hull / ship.maxHull) * hull);
  ship.maxHull = hull;
  SIDES.forEach((side) => {
    const arc = ship.shields[side];
    const shield = Math.round(setup.shield * shieldAt(level) * (sides?.[side] ?? 1));
    arc.current = heal ? shield : Math.min(shield, (arc.current / (arc.max || 1)) * shield);
    arc.max = shield;
  });
  ship.weapons.forEach((weapon) => {
    if (weapon.isHealHull || weapon.isHealShield) weapon.baseDamage = setup.weapons[weapon.id].baseDamage * defenceAt(level);
  });
}

export function buildMob(id: string, kind: MobKind, camp: Camp, home: { x: number; z: number }, def: MobDef = MOBS[kind]): ShipEntity {
  const mob: MobState = {
    kind, def, camp, level: 1, home, mode: 'idle', timer: Math.random() * 6, goal: { ...home }, threat: new Map(), prey: null,
    side: Math.random() < 0.5 ? 1 : -1, behind: 0, attackIn: 1, castIn: 2, vent: 0, link: null, loaded: false, seen: false, run: null, parts: wholeParts(), kept: [0, 0, 0, 0], ran: 0, hurtAt: -99, age: 99, cast: null,
  };
  const ship: ShipEntity = {
    id,
    name: def.name,
    isPlayer: false,
    team: 'beta',
    faction: 'romulan',
    isMinion: true, // they pass through each other and are left alone by the duel AI
    mob,
    shipClass: {
      ...PLAYABLE_SHIP_ARCHETYPES.micro_recon_drone_creep,
      id: `mob_${kind}`, name: def.name, modelType: def.model, assetModelPath: '', maxHull: def.hull, maxShieldPerArc: def.shield / 4,
      maxSpeed: def.speed, turnRate: def.turn, acceleration: 3, mass: def.mass ?? 700, weaponSlots: [], abilities: [],
    } as ShipClass,
    position: { x: home.x, y: 0, z: home.z },
    rotation: { x: 0, y: Math.random() * Math.PI * 2, z: 0 },
    speed: 0,
    targetSpeed: 0,
    hull: def.hull,
    maxHull: def.hull,
    shields: arcs(def.shield / 4),
    subsystems: { weapons: 100, shields: 100, engines: 100, auxiliary: 100 },
    power: { ...EVEN_POWER },
    powerPreset: 'balanced',
    weapons: [],
    abilities: [],
    targetId: null,
    targetedSubsystem: null,
    isDestroyed: false,
  };
  setMobLevel(ship);
  return ship;
}

/**
 * It made its move and is wide open: it cannot fly, has no shields and takes `weak` times the damage.
 * Every common enemy but the siege ship pays for its habit like this.
 */
export function burnOut(ship: ShipEntity, seconds: number) {
  const mob = ship.mob!;
  if (mob.vent <= 0) {
    mob.kept = SIDES.map((side) => ship.shields[side].current);
    SIDES.forEach((side) => (ship.shields[side].current = 0));
  }
  mob.cast = null;
  mob.vent = Math.max(mob.vent, seconds);
}

/** True for as long as it is open. Its shields come back afterwards. */
export function drifting(ship: ShipEntity, dt: number): boolean {
  const mob = ship.mob!;
  if (mob.vent <= 0) return false;
  mob.vent -= dt;
  ship.targetSpeed = 0;
  ship.targetAngularVelocity = 0;
  if (mob.vent <= 0) {
    SIDES.forEach((side, i) => {
      // Knocked-out shields stay away until that is over as well, see runParts
      if (isDown(ship, 'shields')) mob.parts.kept[side] = Math.max(mob.parts.kept[side], mob.kept[i]);
      else ship.shields[side].current = mob.kept[i];
    });
  }
  return true;
}

/** Rolls a level from the camp's range and makes the mob whole. */
export function setMobLevel(ship: ShipEntity) {
  const mob = ship.mob!;
  const [low, high] = mob.camp.levels;
  mob.level = low + Math.floor(Math.random() * (high - low + 1));
  const { loaded } = ZONE_TUNING;
  mob.loaded = !!mob.def.siege && Math.random() < loaded.chance;
  mob.seen = false;
  mob.parts = wholeParts();
  ship.name = mob.loaded ? `Loaded ${mob.def.name.split(' ').pop()}` : mob.def.name;
  const growth = (1 + ZONE_TUNING.mob.hull * (mob.level - 1)) * (mob.loaded ? loaded.hull : 1);
  ship.maxHull = Math.round(mob.def.hull * growth);
  ship.hull = ship.maxHull;
  (Object.keys(ship.shields) as ShieldArcKey[]).forEach((side) => {
    const shield = (mob.def.sides?.[side] ?? mob.def.shield / 4) * growth;
    ship.shields[side] = { current: shield, max: shield };
  });
}
