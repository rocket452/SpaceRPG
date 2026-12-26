/**
 * Makes: the versions that every weapon comes in, such as a steady battery or a wide beam. They are a choice and not
 * progress: each one gives something and costs something, none has a level, and the plain ones stay good for ever.
 */
export type When = 'near' | 'behind' | 'slow' | 'fast';

export interface Make {
  id: string;
  /** Goes in front of the name of the weapon. */
  name: string;
  /** For the player, see `Make` in the cards: what it is good for, and what it costs. */
  gives?: string;
  costs?: string;
  /** Left out for those that suit guns and torpedoes. */
  only?: 'guns' | 'torpedoes';
  /** Factors for the numbers of the weapon. */
  damage?: number;
  cooldown?: number;
  /** Also narrows a turret, which reaches all the way round otherwise. */
  arc?: number;
  reach?: number;
  /** Damage that depends on how the ship is flown. */
  bonus?: { when: When; more: number; less: number };
  /** Share of the damage that goes into the weakest shield side of the ship. */
  siphon?: number;
  /** Share of the damage that others in the fight take, who are this close to the one that is hit. */
  burst?: { share: number; wide: number };
  /** Torpedoes: factors for its speed and its steering, seconds that a part stays down, and what it does to shields and hulls. */
  flight?: { speed: number; turn: number };
  down?: number;
  against?: { shield: number; hull: number };
}

/** When a bonus counts: metres to the target, and shares of the top speed. */
export const WHEN = { near: 22, slow: 0.5, fast: 0.8 };

export const PLAIN: Make = { id: 'plain', name: 'Plain' };

export const MAKES: Make[] = [
  PLAIN,
  { id: 'wide', name: 'Wide', gives: 'Arc 40% wider', costs: '10% less damage', arc: 1.4, damage: 0.9 },
  { id: 'long', name: 'Long', gives: 'Reaches 25% further', costs: '15% less damage', reach: 1.25, damage: 0.85 },
  { id: 'heavy', name: 'Heavy', gives: '60% more damage a shot', costs: 'Takes 75% longer to reload', damage: 1.6, cooldown: 1.75 },
  { id: 'quick', name: 'Quick', gives: 'Reloads a third faster', costs: '30% less damage a shot', damage: 0.7, cooldown: 2 / 3 },

  { id: 'focused', name: 'Focused', only: 'guns', gives: '25% more damage', costs: 'Arc 40% narrower, on a turret as well', arc: 0.6, damage: 1.25 },
  { id: 'close', name: 'Point-blank', only: 'guns', gives: `40% more damage within ${WHEN.near} m`, costs: '25% less from further away', bonus: { when: 'near', more: 1.4, less: 0.75 } },
  { id: 'flank', name: 'Flanking', only: 'guns', gives: '40% more damage from behind', costs: '15% less from any other side', bonus: { when: 'behind', more: 1.4, less: 0.85 } },
  { id: 'steady', name: 'Steady', only: 'guns', gives: '30% more damage below half speed', costs: '20% less when you fly faster', bonus: { when: 'slow', more: 1.3, less: 0.8 } },
  { id: 'running', name: 'Running', only: 'guns', gives: '30% more damage above 80% speed', costs: '20% less when you fly slower', bonus: { when: 'fast', more: 1.3, less: 0.8 } },
  { id: 'siphon', name: 'Siphon', only: 'guns', gives: '20% of its damage goes into your weakest side', costs: '15% less damage', damage: 0.85, siphon: 0.2 },
  { id: 'burst', name: 'Bursting', only: 'guns', gives: '75% of each hit also goes to enemies within 25 m', costs: '20% less damage', damage: 0.8, burst: { share: 0.75, wide: 25 } },

  { id: 'swift', name: 'Swift', only: 'torpedoes', gives: 'Flies 60% faster', costs: 'Steers half as well', flight: { speed: 1.6, turn: 0.5 } },
  { id: 'lasting', name: 'Lasting', only: 'torpedoes', gives: 'The part stays out for 18 s, not 12', costs: '40% less damage', damage: 0.6, down: 18 },
  { id: 'blast', name: 'Blast', only: 'torpedoes', gives: 'Does half its damage to a shield, not a tenth', costs: '30% less to a hull', against: { shield: 0.5, hull: 0.7 } },
];

export const makeOf = (id: string | undefined) => MAKES.find((m) => m.id === id);
