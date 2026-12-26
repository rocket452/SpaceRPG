/** The camps of Glass Moons: pirates and creatures that belong to nobody. Numbers, places and names only, the rules are in Camps.ts. */
import type { MobDef, MobKind } from '../zone/zoneData';
import { MOONS } from './warData';

/** The enemies of Haven Reach, and one that only lives here. */
export type WildKind = MobKind | 'colossus';

export const WILD = {
  color: '#c9a8ff',
  /** What a mob pays, as a share of the experience that it gives in Haven Reach. A hero gets the same number of credits for the last hit. */
  worth: 0.62,
  /** Of the credits: for having hurt it, and for being close. */
  helped: 0.8, near: 0.35,
  /** Everybody comes back a level higher for every so many minutes of the war, up to so many levels. */
  grow: 4, most: 3,
  /** Seconds until a camp is back: in the passes of the belts, and at a moon that nobody took. Never close to somebody. */
  back: { belt: 150, guard: 240, rare: 300 },
  /** When the Relic Keepers come for the first time. */
  rare: 240,
  clear: 95,
  /** How far they follow somebody away from their camp, and how much further while they were just hurt. */
  leash: 120, grudge: 1.3, sight: 140,
  /** Fleets on their way somewhere else are only noticed from this share of the distance, and big announced hits do this share of their damage to them. */
  fleetNotice: 0.6, onFleet: 0.55,
  /** Farther than this from everybody they do not even drift about. */
  asleep: 210,
};

/** When the Colossus comes, and what the side that destroys it gets. */
export const COLOSSUS = {
  first: 8 * 60, warn: 30, again: 6 * 60, color: '#ff9ee0',
  /** Whoever gets it with less than this share of the damage stole it. */
  stolen: 0.4,
  light: { name: 'Glass Light', time: 150, damage: 0.2, shelter: 0.15 },
};

/** What commanders and captains reckon each of them is worth in a fight at level 1, how big it is and how much room it needs. */
export const RANK: Record<WildKind, { power: number; size: 'small' | 'medium' | 'large'; room: number }> = {
  ray: { power: 24, size: 'small', room: 3.6 },
  skiff: { power: 42, size: 'small', room: 3.2 },
  leader: { power: 62, size: 'medium', room: 4 },
  hauler: { power: 105, size: 'medium', room: 5 },
  mender: { power: 26, size: 'small', room: 3 },
  jelly: { power: 74, size: 'medium', room: 4 },
  colossus: { power: 560, size: 'large', room: 9.5 },
};

export const COLOSSUS_DEF: MobDef = {
  name: 'Glass Colossus', model: 'mob_colossus', hostile: true, creature: true,
  hull: 6400, shield: 0, xp: 600, speed: 4.5, turn: 17, mass: 6000, aggro: 48, distance: 24, weak: 1.35,
  sides: { front: 620, port: 620, starboard: 620, back: 620 },
  attack: { damage: 26, cooldown: 2.7, range: 62, color: '#e6d2ff' },
  cast: { name: 'Glare', shape: 'lane', damage: 165, time: 4.4, cooldown: 4.5, length: 84, width: 15, within: 72, color: '#d9b3ff' },
  drop: '', carries: [], makes: [],
  tip: 'Each of its four plates is a shield side. Whoever destroys it strengthens their whole fleet.',
};

export interface CampDef {
  id: string;
  /** In a pass of a belt, in front of a moon that is still free, or the one place of the Colossus. */
  kind: 'belt' | 'guard' | 'great' | 'rare';
  name: string;
  x: number;
  z: number;
  mobs: WildKind[];
  level: number;
  /** The moon that it guards. */
  moon?: string;
}

/** Camps come in pairs like everything else, one for each half of the map. */
const pair = (id: string, kind: CampDef['kind'], name: string, x: number, z: number, mobs: WildKind[], level: number, moons?: [string, string]): CampDef[] => [
  { id, kind, name, x, z, mobs, level, moon: moons?.[0] },
  { id: `${id}2`, kind, name, x: -x, z: -z, mobs, level, moon: moons?.[1] },
];
/** A spot beside a moon, at this distance from its rim, on the way to somewhere else. */
const beside = (id: string, to: { x: number; z: number }, out: number) => {
  const moon = MOONS.find((m) => m.id === id)!;
  const way = Math.atan2(to.x - moon.x, to.z - moon.z);
  return { x: moon.x + Math.sin(way) * (moon.radius + out), z: moon.z + Math.cos(way) * (moon.radius + out) };
};
const thistle = beside('thistle', { x: 0, z: -455 }, 30);
const halloway = beside('halloway', { x: 0, z: 0 }, 30);

export const CAMPS_OF_WAR: CampDef[] = [
  // In the way of every fleet that wants to mine there
  ...pair('thistle', 'guard', 'Skiff pack', thistle.x, thistle.z, ['leader', 'skiff', 'skiff'], 1, ['thistle', 'coalbright']),
  ...pair('halloway', 'guard', 'Slag Hauler', halloway.x, halloway.z, ['hauler', 'mender', 'skiff'], 2, ['halloway', 'wren']),
  { id: 'great', kind: 'guard', name: 'Ember Bells', x: 74, z: 0, mobs: ['jelly', 'jelly', 'jelly'], level: 2, moon: 'great' },
  // In the passes of the belts, for heroes with nothing better to do
  ...pair('inner', 'belt', 'Scrap Skiffs', 161, -126, ['skiff', 'skiff'], 1),
  ...pair('herd', 'belt', 'Drift Rays', -161, -126, ['ray', 'ray', 'ray'], 1),
  ...pair('outer', 'belt', 'Slag Hauler', 357, -357, ['hauler'], 1),
  ...pair('rim', 'belt', 'Ember Bells', 497, 60, ['jelly', 'jelly'], 2),
  // In a hollow of the outer belt, far from everything and worth the way: whoever clears it finds a relic
  ...pair('keeper', 'rare', 'Relic Keepers', 432, -214, ['leader', 'hauler', 'mender', 'skiff'], 2),
  { id: 'colossus', kind: 'great', name: 'Glass Colossus', x: -96, z: 0, mobs: ['colossus'], level: 1 },
];
