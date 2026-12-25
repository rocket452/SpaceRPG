/** Haven Reach: the open hunting map. Numbers, places and names only, the rules are in HuntingZoneController.ts. */
import type { ModelType } from '../../types';

export type MobKind = 'ray' | 'skiff' | 'hauler' | 'mender' | 'jelly';
export type AreaId = 'shoals' | 'yard' | 'ember' | 'works';
export type GearSlot = 'weapon' | 'shield' | 'hull' | 'engine';

export const ZONE_TUNING = {
  maxLevel: 10,
  safeRadius: 62,             // around the outpost: nothing attacks, everything is repaired
  edge: 520,                  // ships are turned back here
  calmAfter: 4,               // seconds without a hit before cruise speed and repairs start
  cruise: 2.1,                // cruise speed compared with combat speed
  calmRepair: 0.07,           // share of hull and shields per second
  safeRepair: 0.22,
  respawn: 4,                 // seconds until a lost ship is back at the outpost
  leash: 142.5,               // a mob gives up this far from its camp
  sight: 180,                 // or when the ship that it follows is this far away
  help: 26,                   // camp mates within this distance join in
  chainTime: 14,              // seconds to the next kill that keeps a chain going
  chainStep: 0.08,            // extra experience per kill in the chain
  chainMax: 5,
  lootReach: 34,
  gearChance: 0.1,
  /** Growth per level above the first. */
  mob: { hull: 0.17, damage: 0.13, xp: 0.12 },
  player: { damage: 0.12, defence: 0.11 },
};

/** Experience needed to leave a level. */
export const xpToNext = (level: number) => Math.round((150 * level ** 1.3) / 10) * 10;

export interface MobDef {
  name: string;
  model: ModelType;
  /** Hostile mobs attack ships that come close, the others only defend themselves. */
  hostile: boolean;
  creature: boolean;
  hull: number;
  shield: number;
  xp: number;
  speed: number;
  turn: number;
  aggro: number;
  /** Preferred distance to its target. */
  distance: number;
  attack?: { damage: number; cooldown: number; range: number; color: string; pulse?: number };
  /** Slow attack that is announced on the ground first. */
  cast?: { name: string; shape: 'lane' | 'circle'; damage: number; time: number; cooldown: number; length: number; width: number; within: number; color: string };
  mend?: { amount: number; cooldown: number; range: number };
  flees?: boolean;
  drop: string;
  tip: string;
}

export const MOBS: Record<MobKind, MobDef> = {
  ray: {
    name: 'Drift Ray', model: 'mob_ray', hostile: false, creature: true,
    hull: 137, shield: 0, xp: 20, speed: 15, turn: 110, aggro: 0, distance: 15,
    attack: { damage: 16, cooldown: 2.3, range: 26, color: '#7df0e0' },
    drop: 'Ray Silk', tip: 'Grazes in herds. Leaves you alone until you shoot.',
  },
  skiff: {
    name: 'Scrap Skiff', model: 'mob_skiff', hostile: true, creature: false,
    hull: 114, shield: 0, xp: 23, speed: 19, turn: 120, aggro: 36, distance: 25,
    attack: { damage: 21, cooldown: 2.5, range: 44, color: '#ffa24d', pulse: 2 },
    flees: true, drop: 'Scrap Plating', tip: 'Hunts in packs and runs for help when badly hurt.',
  },
  hauler: {
    name: 'Slag Hauler', model: 'mob_hauler', hostile: true, creature: false,
    hull: 338, shield: 0, xp: 52, speed: 8, turn: 45, aggro: 34, distance: 34,
    attack: { damage: 26, cooldown: 3.1, range: 48, color: '#ff6b4a' },
    cast: { name: 'Slag Shot', shape: 'lane', damage: 130, time: 2.4, cooldown: 9, length: 64, width: 11, within: 52, color: '#ff7a2e' },
    drop: 'Slag Core', tip: 'Slow and tough. Leave the marked lane or hit it hard to stop the shot.',
  },
  mender: {
    name: 'Mender Drone', model: 'mob_mender', hostile: true, creature: false,
    hull: 94, shield: 78, xp: 34, speed: 13, turn: 100, aggro: 0, distance: 40,
    mend: { amount: 11, cooldown: 2.2, range: 42 },
    drop: 'Mender Circuit', tip: 'Repairs its camp. Take it out first.',
  },
  jelly: {
    name: 'Ember Bell', model: 'mob_jelly', hostile: true, creature: true,
    hull: 215, shield: 0, xp: 40, speed: 9.5, turn: 70, aggro: 30, distance: 7,
    cast: { name: 'Flare', shape: 'circle', damage: 105, time: 2.2, cooldown: 5.5, length: 19, width: 19, within: 17, color: '#ff5fa8' },
    drop: 'Ember Core', tip: 'Drifts in and flares. Keep your distance or outrun the ring.',
  },
};

export interface Area {
  id: AreaId;
  name: string;
  x: number;
  z: number;
  radius: number;
  levels: [number, number];
  color: string;
}

export const AREAS: Area[] = [
  { id: 'shoals', name: 'Grazing Shoals', x: 75, z: 180, radius: 135, levels: [1, 3], color: '#35d6c0' },
  { id: 'yard', name: 'Breaker Yard', x: 300, z: 20, radius: 140, levels: [3, 5], color: '#f0a63c' },
  { id: 'ember', name: 'Ember Drift', x: -255, z: 170, radius: 140, levels: [4, 6], color: '#d05bd8' },
  { id: 'works', name: 'Slag Works', x: -70, z: -300, radius: 150, levels: [6, 8], color: '#ff5a3c' },
];

export interface Camp {
  id: string;
  area: AreaId;
  x: number;
  z: number;
  spread: number;
  levels: [number, number];
  mobs: MobKind[];
  /** Seconds until a destroyed mob is back. */
  respawn: number;
}

const camp = (id: string, area: AreaId, x: number, z: number, levels: [number, number], mobs: MobKind[], spread = 17, respawn = 32): Camp =>
  ({ id, area, x, z, levels, mobs, spread, respawn });

export const CAMPS: Camp[] = [
  camp('shoals1', 'shoals', 28, 112, [1, 1], ['ray', 'ray', 'ray', 'ray'], 24, 24),
  camp('shoals2', 'shoals', 118, 128, [1, 2], ['ray', 'ray', 'ray', 'ray'], 24, 24),
  camp('shoals3', 'shoals', 18, 205, [2, 2], ['skiff', 'skiff'], 13, 28),
  camp('shoals4', 'shoals', 92, 238, [2, 3], ['ray', 'ray', 'ray'], 24, 26),
  camp('shoals5', 'shoals', 168, 205, [2, 3], ['skiff', 'skiff', 'skiff']),
  camp('yard1', 'yard', 218, 62, [3, 3], ['skiff', 'skiff', 'skiff']),
  camp('yard2', 'yard', 276, -34, [3, 4], ['skiff', 'skiff', 'mender']),
  camp('yard3', 'yard', 352, 44, [4, 4], ['hauler', 'skiff', 'skiff']),
  camp('yard4', 'yard', 296, 122, [4, 5], ['hauler', 'hauler']),
  camp('yard5', 'yard', 378, -56, [5, 5], ['hauler', 'skiff', 'skiff', 'mender']),
  camp('ember1', 'ember', -168, 122, [4, 4], ['jelly', 'jelly'], 20),
  camp('ember2', 'ember', -232, 236, [4, 5], ['ray', 'ray', 'ray', 'ray'], 26),
  camp('ember3', 'ember', -288, 132, [5, 5], ['jelly', 'jelly', 'jelly'], 22),
  camp('ember4', 'ember', -346, 224, [6, 6], ['jelly', 'jelly', 'ray', 'ray'], 26),
  camp('works1', 'works', -12, -208, [6, 6], ['skiff', 'skiff', 'hauler', 'mender']),
  camp('works2', 'works', -112, -252, [7, 7], ['hauler', 'hauler', 'mender'], 20),
  camp('works3', 'works', 16, -318, [7, 7], ['skiff', 'skiff', 'skiff', 'skiff', 'mender'], 20),
  camp('works4', 'works', -84, -372, [8, 8], ['hauler', 'hauler', 'hauler'], 24),
  camp('works5', 'works', -186, -322, [7, 8], ['jelly', 'jelly', 'jelly'], 22),
];

export interface ContractDef {
  id: string;
  title: string;
  /** Destroy a kind of mob, any mob of an area, or collect what a kind drops. */
  goal: { type: 'kill' | 'collect'; kind?: MobKind; area?: AreaId; count: number };
  level: number;
  xp: number;
  area: AreaId;
}

export const CONTRACTS: ContractDef[] = [
  { id: 'herd', title: 'Thin the Herd', goal: { type: 'kill', kind: 'ray', count: 6 }, level: 1, xp: 70, area: 'shoals' },
  { id: 'scrap', title: 'Scrap Tax', goal: { type: 'kill', kind: 'skiff', count: 8 }, level: 2, xp: 130, area: 'shoals' },
  { id: 'silk', title: 'Silk for the Sails', goal: { type: 'collect', kind: 'ray', count: 5 }, level: 1, xp: 80, area: 'shoals' },
  { id: 'heavy', title: 'Heavy Haul', goal: { type: 'kill', kind: 'hauler', count: 4 }, level: 3, xp: 260, area: 'yard' },
  { id: 'circuits', title: 'Spare Circuits', goal: { type: 'collect', kind: 'mender', count: 3 }, level: 3, xp: 260, area: 'yard' },
  { id: 'embers', title: 'Snuff the Embers', goal: { type: 'kill', kind: 'jelly', count: 6 }, level: 4, xp: 340, area: 'ember' },
  { id: 'cores', title: 'Warm Cores', goal: { type: 'collect', kind: 'jelly', count: 5 }, level: 4, xp: 360, area: 'ember' },
  { id: 'works', title: 'Works Stoppage', goal: { type: 'kill', area: 'works', count: 12 }, level: 6, xp: 620, area: 'works' },
  { id: 'slag', title: 'Cold Slag', goal: { type: 'collect', kind: 'hauler', count: 5 }, level: 5, xp: 480, area: 'works' },
];

/** How a ship is set up here. The raid versions are far too slow for open country and useless alone. */
export interface ZoneShip {
  classId: string;
  title: string;
  role: string;
  pitch: string;
  speed: number;
  turn: number;
  acceleration: number;
  mass: number;
  hull: number;
  shield: number;
  ranges: number;
  weapons: Record<string, { baseDamage: number; cooldown: number; thickness?: number }>;
  skill: { name: string; hint: string };
  special: { ability: string; name: string; hint: string; cooldown: number };
}

export const ZONE_SHIPS: ZoneShip[] = [
  {
    classId: 'vanguard_brawler', title: 'Meridian', role: 'Heavy',
    pitch: 'Side guns fire at everything around you. Fly into a pack and turn your strong side to it.',
    speed: 16, turn: 52, acceleration: 8, mass: 1900, hull: 620, shield: 150, ranges: 56,
    weapons: {
      brawler_fore_shield_stripper: { baseDamage: 26, cooldown: 1.7 },
      brawler_port_pulse_battery: { baseDamage: 33, cooldown: 1.5 },
      brawler_starboard_pulse_battery: { baseDamage: 33, cooldown: 1.5 },
    },
    skill: { name: 'Rebalance', hint: 'Spreads your shields evenly over all four sides' },
    special: { ability: 'inertial_mine', name: 'Gravity Mine', hint: 'Drops a mine that blows up the whole pack', cooldown: 14 },
  },
  {
    classId: 'vector_dragoon', title: 'Wisp', role: 'Strike',
    pitch: 'Fast and fragile. Charge a plasma shot, line up the nose and let go. It bursts on impact.',
    speed: 25, turn: 92, acceleration: 14, mass: 720, hull: 380, shield: 95, ranges: 58,
    weapons: {
      dragoon_omnidirectional_turret: { baseDamage: 14, cooldown: 1.15 },
      dragoon_charged_bow_plasma: { baseDamage: 100, cooldown: 3 },
    },
    skill: { name: 'Plasma Shot', hint: 'Hold to charge, release to fire along the nose' },
    special: { ability: 'vector_burst', name: 'Vector Burst', hint: 'Dashes in the direction you steer', cooldown: 8 },
  },
  {
    classId: 'sanctuary_support', title: 'Solace', role: 'Support',
    pitch: 'Its drain beam jumps between enemies and feeds your shields. Mend yourself or a captain nearby.',
    speed: 20, turn: 72, acceleration: 11, mass: 1200, hull: 470, shield: 115, ranges: 54,
    weapons: {
      support_shield_transfer_beam: { baseDamage: 44, cooldown: 5 },
      support_hull_repair_beam: { baseDamage: 52, cooldown: 5 },
      support_defensive_phaser: { baseDamage: 28, cooldown: 1.6, thickness: 1.3 },
    },
    skill: { name: 'Mend', hint: 'Repairs hull and shields, yours or a selected captain’s' },
    special: { ability: 'aegis_restoration_pulse', name: 'Aegis Wave', hint: 'Heals you and every captain in reach', cooldown: 18 },
  },
];

export const zoneShipFor = (classId: string) => ZONE_SHIPS.find((s) => s.classId === classId) ?? ZONE_SHIPS[0];

/** Computer-flown captains who hunt here as well. */
export const CAPTAINS = [
  { name: 'Orla Venn', classId: 'vector_dragoon', level: 3, camps: ['shoals2', 'shoals4', 'shoals5', 'yard1'] },
  { name: 'Teodor Pike', classId: 'vanguard_brawler', level: 5, camps: ['yard2', 'yard3', 'yard4', 'ember1'] },
  { name: 'Sable Okoro', classId: 'sanctuary_support', level: 6, camps: ['ember2', 'ember3', 'ember1', 'yard5'] },
];

export const RARITY = [
  { name: 'Common', color: '#cbd5e1', factor: 1, weight: 70 },
  { name: 'Fine', color: '#4ade80', factor: 1.5, weight: 23 },
  { name: 'Rare', color: '#60a5fa', factor: 2.2, weight: 7 },
  { name: 'Sunforged', color: '#ffb84d', factor: 3, weight: 0 },   // only from the Hollow Sun raid
  { name: 'Stormforged', color: '#c4a1ff', factor: 3.3, weight: 0 }, // only from the Singing Storm raid
];
export const GEAR: Record<GearSlot, { name: string; stat: string }> = {
  weapon: { name: 'Focusing Coil', stat: 'damage' },
  shield: { name: 'Shield Lattice', stat: 'shields' },
  hull: { name: 'Hull Weave', stat: 'hull' },
  engine: { name: 'Drive Tuning', stat: 'speed' },
};
