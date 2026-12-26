/** Haven Reach: the open hunting map. Numbers, places and names only, the rules are in HuntingZoneController.ts. */
import type { ModelType, ShieldArcKey, Weapon } from '../../types';
import type { Part } from './parts';

export type MobKind = 'ray' | 'skiff' | 'leader' | 'hauler' | 'mender' | 'jelly';
export type AreaId = 'shoals' | 'yard' | 'ember' | 'works';
export type GearSlot = 'weapon' | 'hull';

export const ZONE_TUNING = {
  maxLevel: 10,
  safeRadius: 62,             // around the outpost: nothing attacks, everything is repaired
  edge: 520,                  // ships are turned back here
  calmAfter: 4,               // seconds without a hit before repairs start and the jump drive works
  /** A course longer than `least` is jumped after `wind` seconds. The jump ends `short` of the goal, or `wary` metres from a hostile mob. */
  jump: { wind: 2.5, speed: 90, least: 90, short: 42, wary: 58 },
  calmRepair: 0.03,           // share of hull and shields per second. Slow, so that the damage of one fight is still felt in the next
  safeRepair: 0.22,
  respawn: 4,                 // seconds until a lost ship is back at the outpost
  leash: 142.5,               // a mob gives up this far from its camp
  grudge: { time: 8, reach: 1.6 }, // but goes this much further while it was hurt in the last seconds
  sight: 180,                 // or when the ship that it follows is this far away
  help: 26,                   // camp mates within this distance join in
  chainTime: 14,              // seconds to the next kill that keeps a chain going, unless the mob gives more
  chainStep: 0.08,            // extra experience per kill in the chain
  chainMax: 5,
  lootReach: 34,
  gearChance: 0.05,
  weaponChance: 0.1,          // per pod, like gear. Which one depends on who carried it, see `carries` and `makes`
  /** One in so many siege ships is a loaded one: it fires twice, and carries gear and a weapon for sure. */
  loaded: { chance: 0.12, hull: 1.2, xp: 1.8, credits: 2.5, again: 3.2, swing: 0.9 },
  /** Growth per level above the first. */
  mob: { hull: 0.17, damage: 0.13, xp: 0.12 },
  player: { damage: 0.12, defence: 0.11, shield: 0.14 },
};

/** Experience needed to leave a level. */
export const xpToNext = (level: number) => Math.round((150 * level ** 1.3) / 10) * 10;

/** How a siege ship can be beaten: from behind, while it cannot turn. */
export interface Siege {
  /** It charges once its prey is this close to the line of its bow, in radians. */
  aim: number;
  /** Seconds that it tries to line up before it charges anyway. */
  patience: number;
  /** Seconds that it cools down after a shot. It cannot turn. */
  vent: number;
  /** Losing this share of its hull while it charges makes the shot blow up inside, which costs it another share. */
  breaks: number;
  backfire: number;
  /** Its small gun reaches this far round from the bow, in radians. */
  gun: number;
}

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
  /**
   * Swells up and bursts, see bells.ts. It drifts after its prey with `chase` metres per second, and mobs that are
   * caught in the burst lose the share `burns` of their hull. Everybody involved is open for `spent` seconds, but the
   * one that burst only for `sated` seconds if it hit a ship.
   */
  swell?: { chase: number; burns: number; spent: number; sated: number };
  /** Repairs a friend within `reach` through a line that can be cut, see menders.ts. */
  mend?: {
    /** Points per second, for `time` seconds, with `rest` seconds in between. */
    heal: number; time: number; rest: number; reach: number;
    /** How far round its prey it stays from that friend, in radians. */
    across: number;
    /** A ship cuts the line when it is within `wide` metres of it for `touch` seconds. */
    wide: number; touch: number;
    /** The share of one shield side that the cut gives it, and how long the drone is open afterwards. */
    feeds: number; spent: number;
  };
  /** Four shield sides of their own, instead of one shield all around. */
  sides?: Record<ShieldArcKey, number>;
  /** What it cannot do while one of its parts is knocked out, see parts.ts. Without this it has none, like all creatures. */
  parts?: Record<Part, string>;
  /** The part that its announced attack knocks out of a ship when it gets through the shield. */
  cripples?: Part;
  /** All damage is multiplied by this while it is open, or for a siege ship the damage from behind. */
  weak?: number;
  /** Fights as part of a pack, see packs.ts. `damage` is that of an attack run, a leader sends the others. */
  pack?: { damage: number; leads?: boolean };
  /** Fights with its bow: it brings its nose round, holds still to charge, and has to cool down after the shot. */
  siege?: Siege;
  mass?: number;
  /** Loot pods that it leaves, one if nothing is said. */
  pods?: number;
  /** Seconds that a chain lasts after it is destroyed. */
  chain?: number;
  drop: string;
  /** The weapons that it can leave behind, see YARD_WEAPONS, and the makes that it mostly has them in, see makes.ts. */
  carries: string[];
  makes: string[];
  tip: string;
}

export const MOBS: Record<MobKind, MobDef> = {
  ray: {
    name: 'Drift Ray', model: 'mob_ray', hostile: false, creature: true,
    hull: 192, shield: 0, xp: 20, speed: 15, turn: 55, aggro: 0, distance: 15,
    attack: { damage: 16, cooldown: 2.3, range: 26, color: '#7df0e0' },
    drop: 'Ray Silk', carries: ['beam', 'pulse'], makes: ['wide', 'long'], tip: 'Grazes in herds. Leaves you alone until you shoot.',
  },
  skiff: {
    name: 'Scrap Skiff', model: 'mob_skiff', hostile: true, creature: false,
    hull: 182, shield: 0, xp: 34, speed: 19, turn: 75, aggro: 36, distance: 25,
    sides: { front: 98, port: 98, starboard: 98, back: 0 }, weak: 2,
    pack: { damage: 60 },
    parts: { engines: 'cannot ram you', weapons: 'cannot shoot', shields: 'has no shields and takes a third more damage' },
    attack: { damage: 12, cooldown: 3.2, range: 46, color: '#ffa24d', pulse: 2 },
    drop: 'Scrap Plating', carries: ['pulse', 'beam'], makes: ['close', 'running'], tip: 'Rams you down a marked lane. Get out of it: after a miss it is burnt out for longer, without shields. Shoot.',
  },
  leader: {
    name: 'Pack Leader', model: 'mob_leader', hostile: true, creature: false,
    hull: 252, shield: 0, xp: 70, speed: 17, turn: 60, aggro: 38, distance: 38,
    sides: { front: 98, port: 98, starboard: 98, back: 0 }, weak: 2,
    pack: { damage: 75, leads: true }, cripples: 'weapons',
    parts: { engines: 'cannot fly', weapons: 'cannot send its skiffs', shields: 'has no shields and takes a third more damage' },
    attack: { damage: 15, cooldown: 3.4, range: 50, color: '#ff6b4a' },
    pods: 2, chain: 30,
    drop: 'Pack Banner', carries: ['lance', 'jam'], makes: ['flank', 'focused', 'swift', 'lasting'], tip: 'Sends its skiffs at you from both sides. Without it the pack falls apart.',
  },
  hauler: {
    name: 'Slag Hauler', model: 'mob_hauler', hostile: true, creature: false,
    hull: 448, shield: 0, xp: 90, speed: 6, turn: 22, mass: 2600, aggro: 40, distance: 30,
    sides: { front: 301, port: 98, starboard: 98, back: 0 }, weak: 1.5,
    cripples: 'engines',
    parts: { engines: 'cannot turn to you', weapons: 'cannot fire, a charging shot blows up inside', shields: 'has no shields and takes a third more damage' },
    siege: { aim: 0.4, patience: 2.5, vent: 6, breaks: 0.22, backfire: 0.2, gun: 2.3 },
    attack: { damage: 20, cooldown: 3.4, range: 48, color: '#ff6b4a' },
    cast: { name: 'Slag Shot', shape: 'lane', damage: 110, time: 5.5, cooldown: 4, length: 64, width: 11, within: 50, color: '#ff7a2e' },
    pods: 3, chain: 45,
    drop: 'Slag Core', carries: ['battery', 'stall'], makes: ['heavy', 'steady', 'blast'], tip: 'Strong in front, open at the back. It cannot turn while it charges, so fly around behind it.',
  },
  mender: {
    name: 'Mender Drone', model: 'mob_mender', hostile: true, creature: false,
    hull: 154, shield: 0, xp: 45, speed: 13, turn: 50, aggro: 0, distance: 27,
    sides: { front: 84, port: 84, starboard: 84, back: 84 }, weak: 2,
    parts: { engines: 'cannot fly', weapons: 'cannot repair', shields: 'has no shields and takes a third more damage' },
    mend: { heal: 13, time: 10, rest: 3.5, reach: 66, across: 2.3, wide: 5, touch: 0.3, feeds: 0.5, spent: 7 },
    drop: 'Mender Circuit', carries: ['breaker', 'drain'], makes: ['siphon', 'quick'], tip: 'Repairs the others through a line. Fly through the line, and your shields get it instead.',
  },
  jelly: {
    name: 'Ember Bell', model: 'mob_jelly', hostile: true, creature: true,
    hull: 420, shield: 0, xp: 52, speed: 9.5, turn: 45, aggro: 34, distance: 27, weak: 2,
    cripples: 'shields',
    swell: { chase: 5.5, burns: 0.45, spent: 7, sated: 1.5 },
    cast: { name: 'Swelling', shape: 'circle', damage: 115, time: 6.5, cooldown: 2.5, length: 17, width: 17, within: 38, color: '#ff5fa8' },
    drop: 'Ember Core', carries: ['lance', 'breaker'], makes: ['burst'], tip: 'Swells up, follows you and bursts. Fly on: the others trail behind you and get caught in it.',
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

/** Slag Haulers are always alone: their fight is one ship against one. */
export const CAMPS: Camp[] = [
  camp('shoals1', 'shoals', 28, 112, [1, 1], ['ray', 'ray', 'ray', 'ray'], 24, 24),
  camp('shoals2', 'shoals', 118, 128, [1, 2], ['ray', 'ray', 'ray', 'ray'], 24, 24),
  camp('shoals3', 'shoals', 18, 205, [2, 2], ['skiff', 'skiff'], 13, 28),
  camp('shoals4', 'shoals', 92, 238, [2, 3], ['ray', 'ray', 'ray'], 24, 26),
  camp('shoals5', 'shoals', 168, 205, [2, 3], ['leader', 'skiff', 'skiff']),
  camp('shoals8', 'shoals', 138, 66, [1, 2], ['leader', 'skiff', 'skiff'], 14, 28),
  camp('shoals6', 'shoals', -42, 126, [1, 2], ['hauler'], 8, 24),
  camp('shoals9', 'shoals', -52, 216, [2, 2], ['jelly', 'jelly'], 16, 28),
  camp('shoals10', 'shoals', 195, 135, [2, 2], ['skiff', 'mender'], 11, 28),
  camp('shoals7', 'shoals', 12, 286, [2, 3], ['hauler'], 8, 24),
  camp('yard1', 'yard', 218, 62, [3, 3], ['leader', 'skiff', 'skiff']),
  camp('yard2', 'yard', 276, -34, [3, 4], ['skiff', 'skiff', 'mender']),
  camp('yard3', 'yard', 352, 44, [4, 4], ['hauler'], 8, 28),
  camp('yard4', 'yard', 296, 122, [4, 5], ['hauler'], 8, 28),
  camp('yard5', 'yard', 378, -56, [5, 5], ['leader', 'skiff', 'mender']),
  camp('yard6', 'yard', 205, -30, [3, 3], ['hauler'], 8, 28),
  camp('yard7', 'yard', 306, -104, [5, 5], ['hauler'], 8, 28),
  camp('ember1', 'ember', -168, 122, [4, 4], ['jelly', 'jelly'], 20),
  camp('ember2', 'ember', -232, 236, [4, 5], ['ray', 'ray', 'ray', 'ray'], 26),
  camp('ember3', 'ember', -288, 132, [5, 5], ['jelly', 'jelly', 'jelly'], 22),
  camp('ember4', 'ember', -346, 224, [6, 6], ['jelly', 'jelly', 'ray', 'ray'], 26),
  camp('works1', 'works', -12, -208, [6, 6], ['leader', 'skiff', 'mender']),
  camp('works2', 'works', -112, -252, [7, 7], ['hauler'], 8, 28),
  camp('works3', 'works', 16, -318, [7, 7], ['leader', 'skiff', 'skiff', 'skiff'], 20),
  camp('works4', 'works', -84, -372, [8, 8], ['hauler'], 8, 28),
  camp('works5', 'works', -186, -322, [7, 8], ['jelly', 'jelly', 'jelly'], 22),
  camp('works6', 'works', -34, -278, [6, 7], ['hauler'], 8, 28),
  camp('works7', 'works', -158, -392, [8, 8], ['hauler'], 8, 28),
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
  { id: 'doorstep', title: 'Slag on the Doorstep', goal: { type: 'kill', kind: 'hauler', count: 2 }, level: 1, xp: 150, area: 'shoals' },
  { id: 'herd', title: 'Thin the Herd', goal: { type: 'kill', kind: 'ray', count: 6 }, level: 1, xp: 70, area: 'shoals' },
  { id: 'scrap', title: 'Scrap Tax', goal: { type: 'kill', kind: 'skiff', count: 8 }, level: 2, xp: 130, area: 'shoals' },
  { id: 'pack', title: 'Break the Pack', goal: { type: 'kill', kind: 'leader', count: 2 }, level: 2, xp: 200, area: 'shoals' },
  { id: 'bells', title: 'Handle with Care', goal: { type: 'kill', kind: 'jelly', count: 4 }, level: 2, xp: 170, area: 'shoals' },
  { id: 'line', title: 'Cut the Line', goal: { type: 'kill', kind: 'mender', count: 2 }, level: 2, xp: 170, area: 'shoals' },
  { id: 'silk', title: 'Silk for the Sails', goal: { type: 'collect', kind: 'ray', count: 5 }, level: 1, xp: 80, area: 'shoals' },
  { id: 'heavy', title: 'Heavy Haul', goal: { type: 'kill', kind: 'hauler', count: 3 }, level: 3, xp: 260, area: 'yard' },
  { id: 'circuits', title: 'Spare Circuits', goal: { type: 'collect', kind: 'mender', count: 3 }, level: 3, xp: 260, area: 'yard' },
  { id: 'embers', title: 'Snuff the Embers', goal: { type: 'kill', kind: 'jelly', count: 6 }, level: 4, xp: 340, area: 'ember' },
  { id: 'cores', title: 'Warm Cores', goal: { type: 'collect', kind: 'jelly', count: 5 }, level: 4, xp: 360, area: 'ember' },
  { id: 'works', title: 'Works Stoppage', goal: { type: 'kill', area: 'works', count: 12 }, level: 6, xp: 620, area: 'works' },
  { id: 'slag', title: 'Cold Slag', goal: { type: 'collect', kind: 'hauler', count: 3 }, level: 5, xp: 480, area: 'works' },
];

/** How a ship is set up here. It flies like its class does everywhere, see flight.ts, only its strength is its own. */
export interface ZoneShip {
  classId: string;
  title: string;
  role: string;
  pitch: string;
  hull: number;
  shield: number;
  ranges: number;
  weapons: Record<string, { baseDamage: number; cooldown: number; thickness?: number }>;
  /** What the player mounted in the shipyard. It takes the place of the guns, the weapons behind the skill on E stay. */
  fitted?: Weapon[];
  skill: { name: string; hint: string };
  special: { ability: string; name: string; hint: string; cooldown: number };
}

export const ZONE_SHIPS: ZoneShip[] = [
  {
    classId: 'vanguard_brawler', title: 'Meridian', role: 'Heavy',
    pitch: 'Its heaviest guns point sideways. Turn your side to the enemy, then fire the whole broadside.',
    hull: 620, shield: 150, ranges: 56,
    weapons: {
      brawler_fore_shield_stripper: { baseDamage: 77, cooldown: 4.5 },
      brawler_port_pulse_battery: { baseDamage: 111, cooldown: 4.5 },
      brawler_starboard_pulse_battery: { baseDamage: 111, cooldown: 4.5 },
    },
    skill: { name: 'Rebalance', hint: 'Spreads your shields evenly over all four sides' },
    special: { ability: 'inertial_mine', name: 'Gravity Mine', hint: 'Drops a mine that blows up the whole pack', cooldown: 14 },
  },
  {
    classId: 'vector_dragoon', title: 'Wisp', role: 'Strike',
    pitch: 'Fast and fragile. Charge a plasma shot, line up the nose and let go. It bursts on impact.',
    hull: 380, shield: 95, ranges: 58,
    weapons: {
      dragoon_omnidirectional_turret: { baseDamage: 44, cooldown: 3 },
      dragoon_charged_bow_plasma: { baseDamage: 100, cooldown: 6 },
    },
    skill: { name: 'Plasma Shot', hint: 'Hold to charge, release to fire along the nose' },
    special: { ability: 'vector_burst', name: 'Vector Burst', hint: 'Side thrusters push the ship over, the way you are turning', cooldown: 10 },
  },
  {
    classId: 'sanctuary_support', title: 'Solace', role: 'Support',
    pitch: 'Its drain beam jumps between enemies and feeds your shields. Mend yourself or a captain nearby.',
    hull: 470, shield: 115, ranges: 54,
    weapons: {
      support_shield_transfer_beam: { baseDamage: 24, cooldown: 5 },
      support_hull_repair_beam: { baseDamage: 28, cooldown: 5 },
      support_defensive_phaser: { baseDamage: 60, cooldown: 3.5, thickness: 1.8 },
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
  hull: { name: 'Hull Weave', stat: 'hull' },
};
