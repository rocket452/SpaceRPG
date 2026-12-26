/** Glass Moons: two fleets at war over moons of crystal. Numbers, places and names only, the rules are in WarController.ts. */
import type { ShieldArcKey, WarModel } from '../../types';

export type Side = 'tide' | 'cinder';
export type ShipKind = 'miner' | 'builder' | 'tender' | 'frigate' | 'flak' | 'cruiser' | 'bombard' | 'battleship' | 'drone';
export type StationKind = 'command' | 'refinery' | 'shipyard' | 'drydock' | 'lab' | 'turret';
export type CraftKind = ShipKind | StationKind;
export type Size = 'small' | 'medium' | 'large' | 'station';

export const SIDES_OF_WAR: Side[] = ['tide', 'cinder'];
export const otherSide = (side: Side): Side => (side === 'tide' ? 'cinder' : 'tide');
export const TEAM: Record<Side, 'alpha' | 'beta'> = { tide: 'alpha', cinder: 'beta' };

export const FLEETS: Record<Side, { name: string; commander: string; color: string; bolt: string; beam: string; torpedo: string }> = {
  tide: { name: 'Tide Fleet', commander: 'Commander Ila Tarn', color: '#5fe0d0', bolt: '#7df3ff', beam: '#46d9ff', torpedo: '#8ff7e0' },
  cinder: { name: 'Cinder Fleet', commander: 'Commander Rook Vasser', color: '#ff7a5c', bolt: '#ffa24d', beam: '#ff6b4a', torpedo: '#ffb35a' },
};
export const RIVALS: Record<string, string> = {
  vanguard_brawler: 'Captain Bram Oduya', vector_dragoon: 'Captain Kessa Dray', sanctuary_support: 'Captain Iven Sorrel',
  raider_magpie: 'Captain Zofia Lind', siege_harrow: 'Captain Haldor Quill', guard_rampart: 'Captain Mirek Osei',
  tactical_kestrel: 'Captain Rei Solan',
  carrier_osprey: 'Captain Mira Voss',
};

/** They fight for the player's fleet while the player flies a Mason. */
export const MATES: Record<string, string> = {
  tactical_kestrel: 'Captain Lin Marlow',
  carrier_osprey: 'Captain Eva Vale', vanguard_brawler: 'Captain Nela Brandt', vector_dragoon: 'Captain Tomas Rill', sanctuary_support: 'Captain Odile Kerr',
  raider_magpie: 'Captain Joss Verity', siege_harrow: 'Captain Anouk Sable', guard_rampart: 'Captain Renn Falk',
};

export const WAR = {
  edge: 640,                 // ships are turned back here
  dock: 98,                  // around the command station: heroes are repaired and can buy, ships repair more slowly
  calmAfter: 4,              // seconds without a hit before shields recover faster and the jump drive works
  wary: 82,                  // a jump ends this far from an armed enemy
  // Nothing repairs its own hull. Ships fly home for that, and stations need a Mason
  dockRepair: 0.2,           // share of hull and shields per second for a hero at home
  fleetRepair: 0.03,         // and for the hulls of the other ships
  calmShield: 0.015,         // shields out of combat, everywhere
  sight: 145,                // a side sees enemies this far from its own ships and stations
  hidden: 34,                // a hero in an asteroid belt is only seen from this close
  xpReach: 135,              // everybody of the other side this close to a loss learns from it
  assist: 9,                 // seconds after a hit by a hero in which a loss still pays bounty
  crystal: 420,              // at the start
  trickle: 1.4,              // and per second, from the command station
  ships: 26,                 // armed ships that one side can have
  /** Income of a hero in credits per second. */
  wage: 2.2,
  credits: 350,
  /** What each level of the laboratory adds. */
  guns: 0.1,
  armour: 0.1,
  /** After this many minutes command stations no longer recharge, take more damage every minute, and fleets fight harder. No war lasts for ever. */
  weary: 16,
  /** From this minute on the command stations wear out by this share a minute, that of the poorer side faster. */
  last: 23,
  wear: [0.09, 0.15],
};

export interface Gun {
  kind: 'bolt' | 'beam' | 'torpedo';
  damage: number;
  every: number;
  reach: number;
  /** Bolts of one salvo. */
  shots?: number;
  /** Where it points: ahead, to both sides, or all the way round. Half the width in radians. */
  points: 'ahead' | 'sides' | 'round';
  arc?: number;
  /** Damage against each size, 1 if nothing is said. */
  against?: Partial<Record<Size, number>>;
}

export interface CraftBase {
  name: string;
  plural: string;
  size: Size;
  /** Crystal and seconds that it takes to build. */
  cost: number;
  time: number;
  hull: number;
  sides: Record<ShieldArcKey, number>;
  speed: number;
  turn: number;
  mass: number;
  guns: Gun[];
  /** How far it keeps from the ship that it fights, and how it moves there. */
  keeps?: number;
  way?: 'circle' | 'face' | 'far' | 'side' | 'mend';
  /** Hull per second that it repairs, within so many metres. */
  mends?: { heal: number; reach: number };
  /** What commanders reckon it is worth in a fight. */
  power: number;
  xp: number;
  /** Radius that others keep away from. */
  room: number;
  /** What a station does, for the player. */
  tip: string;
}
export interface CraftDef extends CraftBase {
  model: WarModel;
}

const even = (n: number) => ({ front: n, port: n, starboard: n, back: n });

export const CRAFT: Record<CraftKind, CraftDef> = {
  miner: {
    name: 'Miner', plural: 'Miners', model: 'war_miner', size: 'small', cost: 50, time: 9, hull: 170, sides: even(25), speed: 10, turn: 60, mass: 700,
    guns: [], power: 0, xp: 26, room: 3.4, tip: 'Hauls crystal from the moon to the refinery. Without it, its commander cannot build.',
  },
  builder: {
    name: 'Builder', plural: 'Builders', model: 'war_builder', size: 'small', cost: 60, time: 11, hull: 200, sides: even(30), speed: 11, turn: 60, mass: 700,
    guns: [], power: 0, xp: 40, room: 3.4, tip: 'Builds stations.',
  },
  tender: {
    name: 'Tender', plural: 'Tenders', model: 'war_tender', size: 'medium', cost: 110, time: 17, hull: 260, sides: even(60), speed: 11, turn: 48, mass: 900,
    guns: [], way: 'mend', keeps: 26, mends: { heal: 11, reach: 46 }, power: 45, xp: 60, room: 4.6, tip: 'Repairs the ships around it. Take it out first.',
  },
  frigate: {
    name: 'Frigate', plural: 'Frigates', model: 'war_frigate', size: 'small', cost: 55, time: 9, hull: 170, sides: { front: 45, port: 45, starboard: 45, back: 30 }, speed: 15, turn: 70, mass: 650,
    guns: [{ kind: 'bolt', damage: 17, every: 2.1, reach: 36, shots: 2, points: 'ahead', arc: 1.1, against: { large: 0.6, station: 0.55 } }],
    way: 'circle', keeps: 24, power: 38, xp: 30, room: 3.2, tip: 'Quick and weak. It hunts miners and bombards.',
  },
  flak: {
    name: 'Flak frigate', plural: 'Flak frigates', model: 'war_flak', size: 'small', cost: 85, time: 12, hull: 205, sides: even(45), speed: 14, turn: 70, mass: 720,
    guns: [{ kind: 'bolt', damage: 12, every: 2.5, reach: 38, points: 'round' }],
    way: 'circle', keeps: 32, power: 31, xp: 42, room: 3.5, tip: 'Flak hits groups of drones within 46 m. Take it out before committing your squadrons.',
  },
  cruiser: {
    name: 'Cruiser', plural: 'Cruisers', model: 'war_cruiser', size: 'medium', cost: 125, time: 17, hull: 350, sides: { front: 130, port: 90, starboard: 90, back: 45 }, speed: 11, turn: 36, mass: 1400,
    guns: [{ kind: 'beam', damage: 34, every: 2.6, reach: 46, points: 'ahead', arc: 1.3, against: { small: 1.4, large: 0.85, station: 0.7 } }],
    way: 'face', keeps: 34, power: 88, xp: 66, room: 5, tip: 'Strong shield in front, weak behind.',
  },
  bombard: {
    name: 'Bombard', plural: 'Bombards', model: 'war_bombard', size: 'medium', cost: 135, time: 19, hull: 230, sides: { front: 60, port: 40, starboard: 40, back: 30 }, speed: 9.5, turn: 30, mass: 1300,
    guns: [{ kind: 'torpedo', damage: 74, every: 5.2, reach: 74, points: 'ahead', arc: 0.5, against: { small: 0.5, medium: 0.8, large: 1.8, station: 2.1 } }],
    way: 'far', keeps: 64, power: 84, xp: 72, room: 5, tip: 'Slow torpedoes from far away, made for stations and big ships. You can fly out of their way.',
  },
  battleship: {
    name: 'Battleship', plural: 'Battleships', model: 'war_battleship', size: 'large', cost: 360, time: 40, hull: 1000, sides: { front: 210, port: 260, starboard: 260, back: 120 }, speed: 8, turn: 18, mass: 4000,
    guns: [
      { kind: 'bolt', damage: 96, every: 3.6, reach: 52, shots: 5, points: 'sides', arc: 0.75, against: { small: 0.8, station: 0.9 } },
      { kind: 'beam', damage: 46, every: 3.2, reach: 50, points: 'ahead', arc: 0.8 },
    ],
    way: 'side', keeps: 38, power: 300, xp: 210, room: 8.5, tip: 'Its broadsides point left and right. Stay in front of it or behind it.',
  },

  /** Launched by the Mobile Yard of a Mason, and gone after a while. */
  drone: {
    name: 'Drone', plural: 'Drones', model: 'war_drone', size: 'small', cost: 0, time: 0, hull: 150, sides: even(45), speed: 19, turn: 120, mass: 350,
    guns: [{ kind: 'bolt', damage: 21, every: 1.5, reach: 38, shots: 2, points: 'ahead', arc: 1.2, against: { station: 0.8 } }],
    way: 'circle', keeps: 20, power: 34, xp: 12, room: 2.4, tip: 'It fights for a Mason, but not for long.',
  },

  command: {
    name: 'Command station', plural: 'Command stations', model: 'war_command', size: 'station', cost: 0, time: 0, hull: 6000, sides: even(700), speed: 0, turn: 0, mass: 999999,
    guns: [{ kind: 'beam', damage: 62, every: 1.3, reach: 98, points: 'round' }, { kind: 'bolt', damage: 90, every: 2.8, reach: 92, shots: 4, points: 'round' }],
    power: 420, xp: 0, room: 27, tip: 'The heart of the fleet. The war is over when it falls.',
  },
  refinery: {
    name: 'Refinery', plural: 'Refineries', model: 'war_refinery', size: 'station', cost: 210, time: 24, hull: 1500, sides: even(210), speed: 0, turn: 0, mass: 999999,
    guns: [], power: 0, xp: 150, room: 13, tip: 'Miners bring their crystal here. Take it out and the moon is worth nothing to them.',
  },
  shipyard: {
    name: 'Shipyard', plural: 'Shipyards', model: 'war_shipyard', size: 'station', cost: 170, time: 22, hull: 1900, sides: even(260), speed: 0, turn: 0, mass: 999999,
    guns: [], power: 0, xp: 170, room: 16, tip: 'Builds frigates, flak escorts, cruisers, bombards and tenders.',
  },
  drydock: {
    name: 'Dry dock', plural: 'Dry docks', model: 'war_drydock', size: 'station', cost: 320, time: 34, hull: 2400, sides: even(320), speed: 0, turn: 0, mass: 999999,
    guns: [], power: 0, xp: 220, room: 20, tip: 'Builds battleships.',
  },
  lab: {
    name: 'Laboratory', plural: 'Laboratories', model: 'war_lab', size: 'station', cost: 220, time: 28, hull: 1300, sides: even(200), speed: 0, turn: 0, mass: 999999,
    guns: [], power: 0, xp: 160, room: 12, tip: 'Improves the guns and the armour of the whole fleet.',
  },
  turret: {
    name: 'Turret', plural: 'Turrets', model: 'war_turret', size: 'station', cost: 95, time: 13, hull: 760, sides: even(150), speed: 0, turn: 0, mass: 999999,
    guns: [{ kind: 'bolt', damage: 46, every: 2.2, reach: 68, shots: 3, points: 'round', against: { large: 0.8 } }],
    power: 95, xp: 85, room: 6, tip: 'Shoots at everything that comes close.',
  },
};

export const isStation = (kind: CraftKind): kind is StationKind => CRAFT[kind].size === 'station';
export const YARDS: Partial<Record<CraftKind, ShipKind[]>> = {
  command: ['miner', 'builder'], shipyard: ['flak', 'frigate', 'cruiser', 'bombard', 'tender'], drydock: ['battleship'],
};

export const isWarModel = (model?: string): model is WarModel => !!model?.startsWith('war_');
/** Shield radius and hull radius of the models. Stations are hit at their edge, see `aimAt` in the engine. */
export const WAR_SIZES: Record<WarModel, [number, number]> = {
  war_miner: [3.4, 2.4], war_builder: [3.6, 2.4], war_tender: [5, 3.4], war_flak: [4, 2.8], war_frigate: [3.8, 2.6], war_cruiser: [6, 4.2], war_bombard: [5.8, 4], war_battleship: [11, 8], war_drone: [2.8, 1.9],
  war_command: [32, 23], war_refinery: [15, 12], war_shipyard: [20, 16], war_drydock: [25, 21], war_lab: [14, 10], war_turret: [7, 5],
};

// ---------------------------------------------------------------- The map

export interface MoonDef {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  crystal: number;
  color: string;
}

/** Everything is mirrored through the middle, so that nobody has the better half. */
const mirrored = (x: number, z: number) => ({ x: -x, z: -z });
export const HOME: Record<Side, { x: number; z: number }> = { tide: { x: 0, z: -455 }, cinder: mirrored(0, -455) };

export const MOONS: MoonDef[] = [
  { id: 'lantern', name: 'Lantern', x: 118, z: -412, radius: 21, crystal: 4200, color: '#6fe3ff' },
  { id: 'thistle', name: 'Thistle', x: -205, z: -318, radius: 23, crystal: 5400, color: '#a58bff' },
  { id: 'halloway', name: 'Halloway', x: 345, z: -48, radius: 25, crystal: 7500, color: '#7dffb0' },
  { id: 'great', name: 'Great Glass', x: 0, z: 0, radius: 36, crystal: 14000, color: '#ffe08a' },
  { id: 'wren', name: 'Wren', ...mirrored(345, -48), radius: 25, crystal: 7500, color: '#7dffb0' },
  { id: 'coalbright', name: 'Coalbright', ...mirrored(-205, -318), radius: 23, crystal: 5400, color: '#ff9bd0' },
  { id: 'garnet', name: 'Garnet', ...mirrored(118, -412), radius: 21, crystal: 4200, color: '#ff8f7a' },
];

/** A curved band of asteroids: part of a ring around the middle. Angles from the enemy's direction (+Z) towards +X, in degrees. */
export interface Belt {
  name: string;
  radius: number;
  wide: number;
  from: number;
  to: number;
}
export const BELTS: Belt[] = [
  { name: 'Inner Belt', radius: 205, wide: 34, from: 38, to: 142 },
  { name: 'Inner Belt', radius: 205, wide: 34, from: 218, to: 322 },
  { name: 'Outer Belt', radius: 505, wide: 42, from: 68, to: 142 },
  { name: 'Outer Belt', radius: 505, wide: 42, from: 248, to: 322 },
];
export function beltAt(x: number, z: number): Belt | undefined {
  const far = Math.hypot(x, z);
  const turn = ((Math.atan2(x, z) * 180) / Math.PI + 360) % 360;
  return BELTS.find((b) => Math.abs(far - b.radius) < b.wide && turn > b.from && turn < b.to);
}

/** Where stations go at home, seen from the command station with the enemy ahead. +X is on the left. */
export const SITES: Record<'shipyard' | 'drydock' | 'lab' | 'turret', [number, number][]> = {
  shipyard: [[-66, 34], [66, 34], [-88, -34]],
  drydock: [[-34, -66], [44, -68]],
  lab: [[82, -26]],
  turret: [[-34, 78], [34, 78], [-92, 74], [92, 74], [0, 104], [-112, 12]],
};
/** New ships gather here. */
export const RALLY: [number, number] = [0, 128];

export const LEVELS = [
  { id: 'calm', name: 'Easy', text: 'The enemy earns less, and its captain is slow.', income: 0.66, skill: 0.5 },
  { id: 'even', name: 'Normal', text: 'Both fleets are equal. You make the difference.', income: 1, skill: 0.8 },
  { id: 'hard', name: 'Hard', text: 'The enemy earns more, and its captain is good.', income: 1.18, skill: 1 },
] as const;
export type LevelId = (typeof LEVELS)[number]['id'];
