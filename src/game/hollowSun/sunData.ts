/** The Hollow Sun, a raid for five ships. Numbers, names and texts only, the rules are in HollowSunRaid.ts. */
import { PowerDef, Side, SIDES, Verse } from '../raid/crewData';

/** Attacks of the boss. The first four each belong to one of its faces. */
export type FacePower = 'sunlance' | 'cinder' | 'starfall' | 'motes';
export type Power = FacePower | 'hands';

export const BOSS_NAME = 'Caldrith, the Sun Eater';
/** Caldrith's faces go by their colour, because left and right depend on where you look from. */
export const FACE_NAME: Record<Side, string> = { front: 'yellow', port: 'red', back: 'violet', starboard: 'blue' };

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
  sunlance: { damage: 1250, hits: 3, gap: 1.35, half: 0.36, reach: 118 },
  cinder: { marks: [1, 2, 2], radius: 15, damage: 1500, own: 740, burn: [12, 20, 16], burnRadius: 10, burnDamage: 200 },
  starfall: { radius: 14, damage: 3800, need: 3, miss: 1000 },
  motes: { count: [3, 4, 5], hull: 760, speed: 7.6, heal: 0.008, blast: 420 },
  hands: { time: 9, speed: 0.35, width: 3.4, damage: 1000 },
  eclipse: { warning: 7, light: [11, 15], damage: 330, crackAt: 6, crackTime: 4.4, shade: 0.155 },
  moon: { radius: 11, orbit: 62, speed: 0.17 },
  collapse: { from: 112, to: 60, time: 80, burn: 290, power: 1.2, patience: 105, pulse: 440 },
};

/** What each phase does and when, in seconds from its start. Two powers in one line come together. */
export const SCRIPT: Verse<Power>[] = [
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
