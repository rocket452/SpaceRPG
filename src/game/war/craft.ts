/** The ships and stations of the two fleets. */
import type { ShieldArcKey, ShipClass, ShipEntity, WarModel } from '../../types';
import { PLAYABLE_SHIP_ARCHETYPES } from '../ShipArchetypeDefinitions';
import { SIDES } from '../shieldRecharge';
import { CRAFT, CraftBase, CraftKind, isStation, Side, TEAM, WAR_SIZES } from './warData';

export interface Spot { x: number; z: number }

/** What a ship is there for at the moment. */
export type Order =
  | { do: 'wait'; at: Spot }
  | { do: 'mine' }
  | { do: 'build' }
  /** Flies in a fleet, at its place there. */
  | { do: 'fleet' }
  /** Stays with a hero and fights whoever comes close. */
  | { do: 'escort'; hero: string };

export interface Craft {
  /** The camps have ships as well, see Camps.ts. */
  kind: CraftKind | 'wild';
  def: CraftBase;
  side: Side | 'wild';
  station: boolean;
  /** 1 once it is finished. A station under construction does nothing yet. */
  built: number;
  age: number;
  order: Order;
  /** Whom it shoots at. */
  foe: ShipEntity | null;
  /** Seconds until it looks for somebody else, and until it steers again. */
  lookIn: number;
  steerIn: number;
  /** Seconds until each gun is loaded. */
  loads: number[];
  /** It goes round its enemy this way. */
  turn: 1 | -1;
  lastHit: number;
  /** When a hero last hurt it. */
  hurtBy: Map<string, number>;
  /** Seconds that its engines are still out. */
  stalled: number;
  /** Seconds in the dark of a Blackout: it neither flies nor shoots. */
  muted: number;
  /** Somebody who draws all its fire, and until when. */
  drawn: { to: ShipEntity; until: number } | null;
  /** When it flies home for good. */
  until: number;
  /** How fast it works, with a Mason close by. */
  haste: number;
  /** The other side sees it. */
  seen: boolean;
  /** Miners: what they carry, their refinery and what they do there. */
  load: number;
  works: ShipEntity | null;
  step: 'out' | 'dig' | 'back' | 'drop';
  wait: number;
  spot: Spot;
  /** Stations: the moon of a refinery, and what a yard is building. */
  moon: string | null;
  making: { kind: CraftKind; left: number; total: number } | null;
  /** The hero who built it, for the turrets of a Mason. */
  owner: string | null;
  /** The hero who built this refinery, and the crystal that it has brought in so far. */
  founder: string | null;
  earned: number;
  /** Whom a tender repairs. */
  patient: ShipEntity | null;
  /** From heroes close by: more damage done, and less taken. */
  lead: number;
  shelter: number;
  /** After a repair by a Solace: more damage done, and for how many seconds. */
  lift: number;
  liftFor: number;
}

const EVEN_POWER = { weapons: 44.44, shields: 45, engines: 62.5, auxiliary: 43 };

export const buildCraftState = (kind: Craft['kind'], side: Craft['side'], at: Spot, def: CraftBase): Craft => ({
  kind, def, side, station: def.size === 'station', built: 1, age: 0, order: { do: 'wait', at }, foe: null, lookIn: Math.random() * 0.5, steerIn: 0, loads: def.guns.map(() => Math.random()),
  turn: Math.random() < 0.5 ? 1 : -1, lastHit: -99, hurtBy: new Map(), stalled: 0, muted: 0, drawn: null, until: Infinity, haste: 1, seen: false, load: 0, works: null, step: 'out', wait: 0, spot: { ...at }, moon: null, making: null, owner: null, founder: null, earned: 0, patient: null, lead: 1, shelter: 1, lift: 0, liftFor: 0,
});

export function buildCraft(id: string, kind: CraftKind, side: Side, at: Spot, heading: number, armour: number): ShipEntity {
  const def = CRAFT[kind];
  const station = isStation(kind);
  const craft = buildCraftState(kind, side, at, def);
  const ship: ShipEntity = {
    id,
    name: def.name,
    isPlayer: false,
    team: TEAM[side],
    faction: side === 'tide' ? 'federation' : 'cinder',
    isMinion: true, // the usual enemy AI leaves them alone
    craft,
    shipClass: {
      ...PLAYABLE_SHIP_ARCHETYPES.micro_recon_drone_creep,
      id: `war_${kind}`, name: def.name, modelType: def.model, assetModelPath: '', maxHull: def.hull, maxShieldPerArc: def.sides.front,
      maxSpeed: def.speed, turnRate: def.turn, acceleration: station ? 0 : 3.2, mass: def.mass, weaponSlots: [], abilities: [],
    } as ShipClass,
    position: { x: at.x, y: 0, z: at.z },
    rotation: { x: 0, y: heading, z: 0 },
    speed: 0,
    targetSpeed: 0,
    hull: def.hull,
    maxHull: def.hull,
    shields: { front: { current: 0, max: 0 }, port: { current: 0, max: 0 }, back: { current: 0, max: 0 }, starboard: { current: 0, max: 0 } },
    subsystems: { weapons: 100, shields: 100, engines: 100, auxiliary: 100 },
    power: { ...EVEN_POWER },
    powerPreset: 'balanced',
    weapons: [],
    abilities: [],
    targetId: null,
    targetedSubsystem: null,
    isDestroyed: false,
  };
  plate(ship, armour);
  return ship;
}

/** Sets hull and shields for what the laboratory has worked out so far. The share that is left stays the same. */
export function plate(ship: ShipEntity, armour: number) {
  const { def } = ship.craft!;
  const share = ship.hull / ship.maxHull;
  ship.maxHull = Math.round(def.hull * armour);
  ship.hull = ship.maxHull * share;
  SIDES.forEach((side: ShieldArcKey) => {
    const arc = ship.shields[side];
    const left = arc.max ? arc.current / arc.max : 1;
    arc.max = Math.round(def.sides[side] * armour);
    arc.current = arc.max * left;
  });
}

export const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
/** Stations are so big that everything counts to their edge: their shield, and their hull inside of it. For ships it is their middle. */
export const edgeOf = (s: ShipEntity) => (s.craft?.station ? WAR_SIZES[s.shipClass.modelType as WarModel][0] : 0);
export const coreOf = (s: ShipEntity) => (s.craft?.station ? WAR_SIZES[s.shipClass.modelType as WarModel][1] : 0);
export const gapTo = (s: ShipEntity, from: Spot) => Math.max(0, gap(s.position, from) - edgeOf(s));
export const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
export const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
export const roll = (low: number, high: number) => low + Math.random() * (high - low);
export const bearing = (from: Spot, to: Spot) => Math.atan2(to.x - from.x, to.z - from.z);
/** Whether the line between two spots comes this close to a third. */
export function crosses(from: Spot, to: Spot, by: Spot, reach: number): boolean {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const t = clamp(((by.x - from.x) * dx + (by.z - from.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(from.x + dx * t - by.x, from.z + dz * t - by.z) < reach;
}
/** Hull and shields together, as a share of the most that it can have. */
export function health(ship: ShipEntity): number {
  let now = ship.hull;
  let most = ship.maxHull;
  SIDES.forEach((side) => {
    now += ship.shields[side].current * 0.5;
    most += ship.shields[side].max * 0.5;
  });
  return now / most;
}
