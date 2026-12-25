/** What all raids share: the three classes with their abilities, the crew, difficulties and common rules. */
import type { ModelType, ShieldArcKey } from '../../types';

export type Side = ShieldArcKey;
export type Role = 'tank' | 'healer' | 'dps';
export type Difficulty = 'easy' | 'normal' | 'hard';

export const SIDES: Side[] = ['front', 'port', 'back', 'starboard'];
/** Bearing of each side, counted from the nose. A ship's +X is on its left. */
export const BEARING: Record<Side, number> = { front: 0, port: Math.PI / 2, back: Math.PI, starboard: -Math.PI / 2 };
export const SIDE_NAME: Record<Side, string> = { front: 'front', port: 'left', back: 'back', starboard: 'right' };

export interface PowerDef {
  name: string;
  color: string;
  /** Seconds of warning. */
  time: number;
  /** One line for the first time it is seen. */
  about: string;
}
/** What a phase does and when, in seconds from its start. Two powers in one line come together. */
export interface Verse<P> { loop: number; events: { at: number; powers: P[] }[] }

export const RULES = {
  cores: { easy: 5, normal: 3, hard: 2 } as Record<Difficulty, number>,
  comeback: 8,                              // seconds until a lost ship returns
  rest: { after: 4, share: 0.03 },          // a side that is not hit for a while recovers
  scorch: { more: 0.6, time: 16, max: 3 },  // each scorch adds this much to the damage that the side takes
};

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

export const DASH: AbilityDef = { key: 'C', name: 'Dash', hint: 'A quick burst the way you are moving. Nothing can hit you during it', cooldown: 6 };

export interface RaidShip {
  role: Role;
  roleName: string;
  name: string;
  model: ModelType;
  pitch: string;
  duties: string[];
  /** The ship class whose flight values it has, see flight.ts. */
  flies: 'vanguard_brawler' | 'vector_dragoon' | 'sanctuary_support';
  hull: number;
  shield: number;
  /** Few and heavy shots, because the player presses a key for each. */
  guns: { damage: number; every: number; color: string };
  abilities: AbilityDef[];
  stats: { toughness: number; speed: number; damage: number; support: number };
}

export const SHIPS: Record<Role, RaidShip> = {
  tank: {
    role: 'tank', roleName: 'Tank', name: 'Bulwark', model: 'raid_bulwark',
    pitch: 'The boss always turns to you. Take a hit on one side, then turn the next one to it.',
    duties: ['Turn a fresh side to each big hit', 'Brace just before a hit to throw it back', 'Where you stand decides which sides the others can reach'],
    flies: 'vanguard_brawler', hull: 3300, shield: 1350,
    guns: { damage: 325, every: 4, color: '#ffd27a' },
    abilities: [
      { key: '1', name: 'Brace', hint: 'The side facing the boss takes a third of the damage for 2.6 s. Timed right before a hit, it throws it back', cooldown: 8 },
      { key: '2', name: 'Reroute', hint: 'Moves strength from your other sides to the one facing the boss and cools its scorch', cooldown: 12 },
      { key: '3', name: 'Challenge', hint: 'The boss and every small enemy near you come for you for 7 s', cooldown: 15 },
      { key: '4', name: 'Rampart', hint: 'A wall in front of you. Every ship behind it takes far less damage for 8 s', cooldown: 45 },
    ],
    stats: { toughness: 1, speed: 0.51, damage: 0.35, support: 0.6 },
  },
  healer: {
    role: 'healer', roleName: 'Healer', name: 'Vesper', model: 'raid_vesper',
    pitch: 'Keep its beam on the ship that needs it, and be ready with Mend for the big hits.',
    duties: ['Heal with R. It goes to whoever needs it most, or click a ship to choose', 'Save Mend for worn sides before the next hit', 'Bring lost ships back with Rekindle'],
    flies: 'sanctuary_support', hull: 2000, shield: 720,
    guns: { damage: 172, every: 4, color: '#8ff5c8' },
    abilities: [
      { key: '1', name: 'Mend', hint: 'Refills the weakest side of your chosen ship and cools its scorch', cooldown: 3.5 },
      { key: '2', name: 'Tide', hint: 'Heals shields and hull of all ships near you', cooldown: 13 },
      { key: '3', name: 'Sanctuary', hint: 'A dome where you are. Ships inside take half the damage and recover for 8 s', cooldown: 32 },
      { key: '4', name: 'Rekindle', hint: 'Brings a lost ship back at once. With nobody lost, your chosen ship does 35% more damage for 10 s', cooldown: 35 },
      { key: 'R', name: 'Heal Beam', hint: 'Heals one ship for 2.5 s. Stay near it', cooldown: 4 },
    ],
    stats: { toughness: 0.55, speed: 0.74, damage: 0.2, support: 1 },
  },
  dps: {
    role: 'dps', roleName: 'Damage', name: 'Javelin', model: 'raid_javelin',
    pitch: 'Every hit of its guns builds charge. Point the nose at an open side and spend it all with the Spear.',
    duties: ['Break the side that is called', 'Save charge for the open side behind it', 'Shoot small enemies as soon as they appear'],
    flies: 'vector_dragoon', hull: 1750, shield: 640,
    guns: { damage: 200, every: 3, color: '#7fe9ff' },
    abilities: [
      { key: '1', name: 'Spear', hint: 'Spends all charge in one beam along your nose. Aim before you fire', cooldown: 3 },
      { key: '2', name: 'Breaker', hint: 'A torpedo that does triple damage to a side that still stands', cooldown: 11 },
      { key: '3', name: 'Storm', hint: 'Lightning that jumps between all small enemies near you and slows them', cooldown: 14 },
      { key: '4', name: 'Overdrive', hint: 'Your guns reload twice as fast for 9 s. Best against an open side', cooldown: 40 },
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
  /** The healer's beam: `amount` over `time` seconds, `shield` of it for the weakest side and the rest for the hull. */
  tether: { slot: 5, amount: 480, time: 2.5, shield: 0.6, reach: 85 },
  mend: { shield: 460, hull: 200 },
  tide: { reach: 48, shield: 190, hull: 220 },
  sanctuary: { time: 8, radius: 16, share: 0.55, perSecond: 60 },
  rekindle: { share: 0.7, bonus: 1.35, time: 10 },
  spear: { perCharge: 9, least: 20, half: 0.13, reach: 95 },
  charge: { hit: 50, open: 75 },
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
