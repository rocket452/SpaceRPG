/** The Singing Storm, a raid for five ships. Numbers, names and texts only, the rules are in SingingStormRaid.ts. */
import { PowerDef, Side, Verse } from '../raid/crewData';

/** The storm knows two tones. Every ship has them on its shields: gold in front and behind, violet left and right. */
export type Tone = 'gold' | 'violet';
export type Power = 'song' | 'bite' | 'wire' | 'breach' | 'echoes';

export const BOSS_NAME = 'Ondrith, the Storm Singer';
export const TONE_OF: Record<Side, Tone> = { front: 'gold', back: 'gold', port: 'violet', starboard: 'violet' };
export const TONE_SIDES: Record<Tone, [Side, Side]> = { gold: ['front', 'back'], violet: ['port', 'starboard'] };
export const TONE_COLOR: Record<Tone, string> = { gold: '#ffbf2e', violet: '#a874ff' };
export const TONE_TEXT: Record<Tone, string> = { gold: 'front or back', violet: 'left or right' };
export const other = (tone: Tone): Tone => (tone === 'gold' ? 'violet' : 'gold');
export const OPPOSITE: Record<Side, Side> = { front: 'back', back: 'front', port: 'starboard', starboard: 'port' };
/** Left and right depend on where you look from, so Ondrith's flanks go by their fins. */
export const PART_NAME: Record<Side, string> = { front: 'head', back: 'tail', port: 'torn fin', starboard: 'long fin' };

export const POWERS: Record<Power, PowerDef> = {
  song: {
    name: 'Stormsong', color: '#ffe08a', time: 3.2,
    about: 'Waves of gold and violet. Turn a shield side of the same colour to each wave to catch it. Catches make you stronger.',
  },
  bite: {
    name: 'Snapping Jaws', color: '#ff8a5c', time: 3,
    about: 'Three bites at the tank, each in one colour. The side that matches takes far less. Everybody else stays away from the head.',
  },
  wire: {
    name: 'Live Wire', color: '#7de3ff', time: 9,
    about: 'Lightning ties two ships together. Get Ondrith between them and the wire shocks it. Otherwise it shocks the two ships.',
  },
  breach: {
    name: 'Breach', color: '#4fb8ff', time: 5.6,
    about: 'Ondrith dives and comes up under a ship. Leave the circle when it stops moving. After the jump its armour is weak for a moment.',
  },
  echoes: {
    name: 'Echoes', color: '#c9b4ff', time: 2,
    about: 'Each echo answers the song with the other colour, from where it floats. Shoot them down, or stand so that one side faces each.',
  },
};

export const STORM = {
  arena: 118,
  hull: 350000,
  /** Strength of a side of the harness in each phase. The pair that was broken last comes back tougher. */
  side: [12000, 14500, 17000],
  tougher: 1.45,
  /** Seconds that a broken side stays open. Break the opposite one in this time. */
  open: 17,
  /** Both sides of a pair are broken: it cannot move and takes this much more damage, everywhere. */
  grounded: { time: 11, damage: 2.3 },
  gates: [0.68, 0.34],
  body: { half: 25, radius: 12, narrow: 0.6 },   // a capsule. `narrow`: how much the four sides follow its shape
  swim: { speed: 9.5, turn: 26, near: 50 },      // turn in degrees per second, near: how far from the tank it stops
  bolt: { damage: [560, 650, 740], every: [1.6, 1.5, 1.4] },
  volley: { damage: [430, 500, 560], every: [5.5, 4.6, 4], ships: [2, 3, 3] },
  song: { notes: [3, 4, 5], gap: [2.5, 2.1, 1.75], speed: 36, start: 12, damage: [860, 1000, 1150] },
  catch: { heal: 0.24, most: 5, boost: 0.05, back: 900 },   // boost for each catch in a row, back: thrown back from the fifth on
  bite: { hits: 3, gap: 1.55, half: 0.42, reach: 72, caught: 850, damage: 2600 },
  wire: { hold: 1.3, shock: 5000, damage: 1700 },
  breach: { dive: 1.3, lock: 1.6, radius: 21, damage: 2100, winded: 4.5, weak: 1.6 },
  echoes: { count: [2, 2, 3], most: 3, hull: 1500, reach: 54, answer: 1.1, orbit: 60, blast: 420, speed: 15 },
  /** Between the phases Ondrith is out of reach. Four beacons drag it back up. */
  deep: { orbit: 68, near: 15, time: 6.4, more: 0.5, breach: 6.6, warning: 3.1, radius: 18, damage: 1500, patience: 15, press: 80, wait: 9, strike: 1.6 },
  current: 5,                                    // last phase: everything drifts around the eye
  finale: { patience: 112, pulse: 760 },
};

export const SCRIPT: Verse<Power>[] = [
  {
    loop: 56,
    events: [
      { at: 5, powers: ['song'] },
      { at: 17, powers: ['bite'] },
      { at: 27, powers: ['wire'] },
      { at: 39, powers: ['song'] },
      { at: 50, powers: ['bite'] },
    ],
  },
  {
    loop: 72,
    events: [
      { at: 4, powers: ['echoes'] },
      { at: 10, powers: ['song'] },
      { at: 24, powers: ['breach'] },
      { at: 35, powers: ['bite'] },
      { at: 44, powers: ['song'] },
      { at: 58, powers: ['wire'] },
    ],
  },
  {
    loop: 62,
    events: [
      { at: 4, powers: ['song'] },
      { at: 17, powers: ['wire', 'echoes'] },
      { at: 29, powers: ['song'] },
      { at: 42, powers: ['breach'] },
      { at: 52, powers: ['bite'] },
    ],
  },
];
