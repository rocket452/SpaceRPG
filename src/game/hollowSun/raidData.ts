/** The Hollow Sun, a raid for five ships. Numbers, names and texts only, the rules are in HollowSunRaid.ts. */
import type { ModelType, ShieldArcKey } from '../../types';

export type Side = ShieldArcKey;
export type Role = 'tank' | 'healer' | 'dps';
/** Attacks of the boss. The first four each belong to one of its faces. */
export type FacePower = 'sunlance' | 'cinder' | 'starfall' | 'motes';
export type Power = FacePower | 'hands';
export type Difficulty = 'easy' | 'normal' | 'hard';

export const BOSS_NAME = 'Caldrith, the Sun Eater';
export const SIDES: Side[] = ['front', 'port', 'back', 'starboard'];
/** Bearing of each side, counted from the nose. A ship's +X is on its left. */
export const BEARING: Record<Side, number> = { front: 0, port: Math.PI / 2, back: Math.PI, starboard: -Math.PI / 2 };
export const SIDE_NAME: Record<Side, string> = { front: 'front', port: 'left', back: 'back', starboard: 'right' };
/** Caldrith's faces go by their colour, because left and right depend on where you look from. */
export const FACE_NAME: Record<Side, string> = { front: 'yellow', port: 'red', back: 'violet', starboard: 'blue' };

export interface PowerDef {
  name: string;
  color: string;
  /** Seconds of warning. */
  time: number;
  /** One line for the first time it is seen. */
  about: string;
}

export const POWERS: Record<Power, PowerDef> = {
  sunlance: {
    name: 'Sunlance', color: '#ffb02e', time: 3,
    about: 'Three hits on the tank. Each one scorches the side it strikes, so the next should meet another side.',
  },
  cinder: {
    name: 'Cinder Marks', color: '#ff4d3d', time: 5.2,
    about: 'Marked ships explode and leave burning ground. Carry the mark away from the group.',
  },
  starfall: {
    name: 'Starfall', color: '#35c8ff', time: 5.6,
    about: 'The blast is shared by all ships in the blue circle. With fewer than three it hits everybody.',
  },
  motes: {
    name: 'Motes', color: '#b07cff', time: 2,
    about: 'Motes drift in from the edge. Each one that arrives mends a broken face.',
  },
  hands: {
    name: 'Clock Hands', color: '#ffe6a8', time: 3,
    about: 'Two beams turn around Caldrith. Stay close and fly with them, dash through, or hide behind a moon.',
  },
};
export const FACES: Record<Side, FacePower> = { front: 'sunlance', port: 'cinder', starboard: 'starfall', back: 'motes' };
export const sideOf = (power: Power): Side | null => SIDES.find((side) => FACES[side] === power) ?? null;

export const RAID = {
  arena: 112,
  bossRadius: 27,             // nothing gets closer than this to the middle
  crewSize: 5,
  hull: 285000,
  /** Strength of a face in each phase, and the share it comes back with. */
  face: [12500, 14500, 16500],
  faceReturns: [1, 1, 0.55],
  exposed: { time: 13, bonus: 4, damage: 2.2 },   // bonus: extra seconds after an interrupted attack
  stagger: 3.2,
  turn: 34,                   // degrees per second
  /** Shares of the hull at which the light breaks out. */
  gates: [0.7, 0.33],
  bolt: { damage: [420, 480, 530], every: [1.7, 1.6, 1.5] },
  volley: { damage: [320, 370, 400], every: [6.5, 5.5, 5] },
  sunlance: { damage: 1250, hits: 3, gap: 1.35, half: 0.36, reach: 118, scorch: 0.6, scorchTime: 16, scorchMax: 3 },
  cinder: { marks: [1, 2, 2], radius: 15, damage: 1500, own: 740, burn: [12, 20, 16], burnRadius: 10, burnDamage: 200 },
  starfall: { radius: 14, damage: 3800, need: 3, miss: 1000 },
  motes: { count: [3, 4, 5], hull: 760, speed: 7.6, heal: 0.008, blast: 420 },
  hands: { time: 9, speed: 0.35, width: 3.4, damage: 1000 },
  eclipse: { warning: 5, light: [11, 15], damage: 330, crackAt: 6, crackTime: 3.4, shade: 0.155 },
  moon: { radius: 11, orbit: 62, speed: 0.17 },
  collapse: { from: 112, to: 60, time: 80, burn: 290, power: 1.2, patience: 105, pulse: 440 },
  cores: { easy: 5, normal: 3, hard: 2 },
  comeback: 8,                // seconds until a lost ship returns
  rest: { after: 4, share: 0.03 }, // a side that is not hit for a while recovers
};

/** What each phase does and when, in seconds from its start. Two powers in one line come together. */
export const SCRIPT: { loop: number; events: { at: number; powers: Power[] }[] }[] = [
  {
    loop: 54,
    events: [
      { at: 6, powers: ['sunlance'] },
      { at: 17, powers: ['cinder'] },
      { at: 27, powers: ['starfall'] },
      { at: 38, powers: ['motes'] },
      { at: 47, powers: ['sunlance'] },
    ],
  },
  {
    loop: 66,
    events: [
      { at: 5, powers: ['hands'] },
      { at: 20, powers: ['cinder', 'starfall'] },
      { at: 30, powers: ['sunlance'] },
      { at: 40, powers: ['motes'] },
      { at: 47, powers: ['starfall', 'sunlance'] },
      { at: 57, powers: ['cinder'] },
    ],
  },
  {
    loop: 52,
    events: [
      { at: 4, powers: ['cinder', 'starfall'] },
      { at: 13, powers: ['motes', 'sunlance'] },
      { at: 23, powers: ['hands'] },
      { at: 35, powers: ['starfall', 'sunlance'] },
      { at: 44, powers: ['cinder', 'motes'] },
    ],
  },
];

export const LEVELS: Record<Difficulty, { name: string; text: string; damage: number; hull: number }> = {
  easy: { name: 'Easy', text: 'Learn the fight', damage: 0.8, hull: 0.8 },
  normal: { name: 'Normal', text: 'As intended', damage: 1, hull: 1 },
  hard: { name: 'Hard', text: 'Little room for mistakes', damage: 1.22, hull: 1.12 },
};

export interface AbilityDef {
  key: string;
  name: string;
  /** Short enough for the button's tooltip and the ship cards. */
  hint: string;
  cooldown: number;
}

export const DASH: AbilityDef = { key: 'Space', name: 'Dash', hint: 'A quick burst the way you are moving. Nothing can hit you during it', cooldown: 6 };

export interface RaidShip {
  role: Role;
  roleName: string;
  name: string;
  model: ModelType;
  pitch: string;
  duties: string[];
  speed: number;
  /** Degrees per second. */
  turn: number;
  hull: number;
  shield: number;
  guns: { damage: number; every: number; color: string };
  abilities: AbilityDef[];
  stats: { toughness: number; speed: number; damage: number; support: number };
}

export const SHIPS: Record<Role, RaidShip> = {
  tank: {
    role: 'tank', roleName: 'Tank', name: 'Bulwark', model: 'raid_bulwark',
    pitch: 'Caldrith always turns to you. Take its hits on one side, then turn the next one to it.',
    duties: ['Turn a fresh side to each Sunlance hit', 'Brace just before a hit to throw it back', 'Where you stand decides which faces the others can reach'],
    speed: 21, turn: 150, hull: 3300, shield: 1350,
    guns: { damage: 38, every: 0.5, color: '#ffd27a' },
    abilities: [
      { key: '1', name: 'Brace', hint: 'The side facing Caldrith takes a third of the damage for 2.6 s. Timed right before a hit, it throws it back', cooldown: 8 },
      { key: '2', name: 'Reroute', hint: 'Moves strength from your other sides to the one facing Caldrith and cools its scorch', cooldown: 12 },
      { key: '3', name: 'Challenge', hint: 'Every mote near you, and Caldrith itself, comes for you for 7 s', cooldown: 15 },
      { key: '4', name: 'Rampart', hint: 'A wall in front of you. Every ship behind it takes far less damage for 8 s', cooldown: 45 },
    ],
    stats: { toughness: 1, speed: 0.55, damage: 0.35, support: 0.6 },
  },
  healer: {
    role: 'healer', roleName: 'Healer', name: 'Vesper', model: 'raid_vesper',
    pitch: 'Its beam keeps refilling the weakest side of one ship. Choose who needs it, and be ready for the big hits.',
    duties: ['Click a crew member, or press Tab, to choose who is healed', 'Mend scorched sides before the next hit', 'Bring lost ships back with Rekindle'],
    speed: 25, turn: 150, hull: 2000, shield: 720,
    guns: { damage: 24, every: 0.6, color: '#8ff5c8' },
    abilities: [
      { key: '1', name: 'Mend', hint: 'Refills the weakest side of your chosen ship and cools its scorch', cooldown: 3.5 },
      { key: '2', name: 'Tide', hint: 'Heals every side and the hull of all ships near you', cooldown: 13 },
      { key: '3', name: 'Sanctuary', hint: 'A dome where you are. Ships inside take half the damage and recover for 8 s', cooldown: 32 },
      { key: '4', name: 'Rekindle', hint: 'Brings a lost ship back at once. With nobody lost, your chosen ship does 35% more damage for 10 s', cooldown: 35 },
    ],
    stats: { toughness: 0.55, speed: 0.75, damage: 0.2, support: 1 },
  },
  dps: {
    role: 'dps', roleName: 'Damage', name: 'Javelin', model: 'raid_javelin',
    pitch: 'Its guns fire by themselves and build charge. Point the nose at an open side and spend it all with the Spear.',
    duties: ['Break the face that is called, its attack is cancelled', 'Save charge for the open side behind it', 'Shoot motes before they reach Caldrith'],
    speed: 28, turn: 175, hull: 1750, shield: 640,
    guns: { damage: 24, every: 0.4, color: '#7fe9ff' },
    abilities: [
      { key: '1', name: 'Spear', hint: 'Spends all charge in one beam along your nose. Aim before you fire', cooldown: 0.8 },
      { key: '2', name: 'Breaker', hint: 'A torpedo that does triple damage to a standing face', cooldown: 11 },
      { key: '3', name: 'Storm', hint: 'Lightning that jumps between all motes near you and slows them', cooldown: 14 },
      { key: '4', name: 'Overdrive', hint: 'Guns fire twice as fast for 9 s. Best against an open side', cooldown: 40 },
    ],
    stats: { toughness: 0.45, speed: 1, damage: 1, support: 0.1 },
  },
};

export const SKILL = {
  dash: { time: 0.28, speed: 92, safe: 0.42 },
  brace: { time: 2.6, share: 0.35, perfect: 0.65, counter: 2600, refill: 0.25 },
  reroute: { drawn: 0.5 },
  challenge: { time: 7, reach: 75 },
  rampart: { time: 8, half: 0.5, share: 0.4, ahead: 9 },
  tether: { perSecond: 120, reach: 85 },
  mend: { shield: 460, hull: 200 },
  tide: { reach: 48, shield: 190, hull: 220 },
  sanctuary: { time: 8, radius: 16, share: 0.55, perSecond: 60 },
  rekindle: { share: 0.7, bonus: 1.35, time: 10 },
  spear: { perCharge: 9, least: 20, half: 0.13, reach: 95 },
  charge: { hit: 6, open: 9 },
  breaker: { damage: 430, faces: 3, speed: 62 },
  storm: { damage: 480, reach: 65, slow: 4 },
  overdrive: { time: 9, speed: 1.2 },
  gunReach: 72,
};

/** The rest of the crew, flown by the computer. */
export const CREW: Record<Role, { name: string; color: string }[]> = {
  tank: [{ name: 'Teodor Pike', color: '#ffcf70' }],
  healer: [{ name: 'Sable Okoro', color: '#7ef0b8' }],
  dps: [{ name: 'Orla Venn', color: '#7fd4ff' }, { name: 'Juno Ash', color: '#ff9f8a' }, { name: 'Ravi Holt', color: '#c9a7ff' }],
};
