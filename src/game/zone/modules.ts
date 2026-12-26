/**
 * What goes into the four slots of a ship: an engine, a shield, a coil for its guns and a weave for its hull.
 *
 * None of them is better than another. Each gives one thing and takes another away, there are no levels and no rarities,
 * and the standard ones stay a fair choice for ever. So a new one is another way to fly, not a stronger ship. Half of them
 * are sold at the outpost. The others are built there from what one kind of enemy leaves behind, and do what that enemy does.
 *
 * Once a pilot has one, every hull can use it. The numbers are here, what happens in a fight is in moduleEffects.ts.
 */
import type { ShieldArcKey } from '../../types';
import { BOOST, type Drive } from '../flight';
import { MOBS, type MobKind } from './zoneData';
import type { ZoneProgress } from './zoneProgress';

export type ModuleSlot = 'engine' | 'shield' | 'coil' | 'weave';

/** A factor for the damage that grows from one number to another in so many seconds. */
export interface Growth {
  from: number;
  to: number;
  time: number;
}

export interface Module {
  id: string;
  slot: ModuleSlot;
  name: string;
  /** What it is good at, and what that costs. The standard ones have neither. */
  gives: string;
  costs?: string;
  /** Credits at the outpost, or what it is built from. */
  price?: number;
  built?: { from: MobKind; count: number };

  // Engines. The numbers are factors.
  top?: number;
  turn?: number;
  drive?: Drive;
  /** A boost leaves fire behind: damage in every `tick` of seconds to enemies within `wide` metres of it, for `time` seconds. */
  wake?: { damage: number; tick: number; wide: number; time: number };

  // Shields. The sides are factors, and so is the recharge: one number, or one at rest and one at full speed.
  sides?: Record<ShieldArcKey, number>;
  recharge?: number | { rest: number; full: number };
  /** The side that was picked with the arrow keys throws this share of every hit back, and nothing recharges meanwhile. */
  mirror?: number;
  /** A side that breaks hurts every enemy within `wide` metres, at most once in `rest` seconds. */
  blast?: { damage: number; wide: number; rest: number };

  // Coils. All numbers are factors for the damage.
  against?: { shield: number; hull: number };
  /** Grows while a gun is ready and nobody fires it. */
  waits?: Growth;
  /** Grows while the ship hits nobody but the same enemy. */
  grudge?: Growth;
  /** Against an enemy with a part knocked out, and against all others. */
  wrecks?: { more: number; less: number };
  /** While a side of the ship's own shield is `below` this share, and while none is. */
  spite?: { more: number; less: number; below: number };
  /** Every kill makes all guns ready at once. */
  frenzy?: { less: number };

  // Weaves. Hull and weight are factors.
  hull?: number;
  weight?: number;
  /** What announced attacks do to the ship, and all other hits. An announced one does not knock out parts either. */
  braced?: { marked: number; others: number };
  /** Share of the hull that comes back every second in a fight, and a factor for the recharge of the shield. */
  mends?: number;
  slower?: number;
  /** Share of the usual distance at which enemies notice the ship, and the damage in the first `time` seconds to one that had not. */
  hidden?: { notice: number; more: number; time: number };
  /** Once in every fight the ship is not lost: it bursts, and flies on with this share of its hull. */
  rise?: { hull: number; damage: number; wide: number };
}

const all = (share: number) => ({ front: share, port: share, starboard: share, back: share });
const PRICE = 300;

export const MODULES: Module[] = [
  { id: 'engine', slot: 'engine', name: 'Standard drive', gives: 'No weak spot, nothing special' },
  { id: 'gyro', slot: 'engine', name: 'Gyro drive', gives: 'Turns 35% faster', costs: 'Top speed 20% lower', price: PRICE, turn: 1.35, top: 0.8 },
  { id: 'comet', slot: 'engine', name: 'Comet drive', gives: 'Top speed 25% higher', costs: 'Turns 15% slower', price: PRICE, top: 1.25, turn: 0.85 },
  {
    id: 'tug', slot: 'engine', name: 'Tug drive', gives: 'Flies backwards at 70% speed', costs: `Boost every 26 s, not ${BOOST.cooldown}`, price: PRICE,
    drive: { back: -0.7, boost: { ...BOOST, cooldown: 26 } },
  },
  {
    id: 'sprint', slot: 'engine', name: 'Sprint drive', gives: `Boost every 8 s, not ${BOOST.cooldown}`, costs: 'Shorter boost, top speed 10% lower', built: { from: 'skiff', count: 8 },
    top: 0.9, drive: { boost: { ...BOOST, time: 2, cooldown: 8 } },
  },
  {
    id: 'sidestep', slot: 'engine', name: 'Sidestep drive', gives: 'Boost jumps to the side you turn to, or back', costs: 'No boost forwards', built: { from: 'leader', count: 4 },
    drive: { boost: { ...BOOST, cooldown: 11 }, jump: { metres: 15, time: 1.1 } },
  },
  {
    id: 'ember', slot: 'engine', name: 'Ember drive', gives: 'Boost leaves fire that burns enemies', costs: `Boost every 22 s, not ${BOOST.cooldown}`, built: { from: 'jelly', count: 5 },
    drive: { boost: { ...BOOST, cooldown: 22 } }, wake: { damage: 18, tick: 0.5, wide: 6.5, time: 8 },
  },

  { id: 'shield', slot: 'shield', name: 'Standard shield', gives: 'Four equal sides' },
  { id: 'prow', slot: 'shield', name: 'Prow shield', gives: 'Front 50% stronger', costs: 'Back 60% weaker', price: PRICE, sides: { front: 1.5, port: 1, starboard: 1, back: 0.4 } },
  { id: 'broadside', slot: 'shield', name: 'Broadside shield', gives: 'Left and right 35% stronger', costs: 'Front and back 40% weaker', price: PRICE, sides: { front: 0.6, port: 1.35, starboard: 1.35, back: 0.6 } },
  { id: 'spring', slot: 'shield', name: 'Spring shield', gives: 'Recharges 5 times as fast', costs: 'Every side 30% weaker', price: PRICE, sides: all(0.7), recharge: 5 },
  {
    id: 'slipstream', slot: 'shield', name: 'Slipstream shield', gives: 'Recharges up to 3 times as fast the faster you fly', costs: 'Hardly recharges when you stop', built: { from: 'ray', count: 8 },
    recharge: { rest: 0.2, full: 3 },
  },
  {
    id: 'powder', slot: 'shield', name: 'Powder shield', gives: 'A side that breaks blasts enemies close by', costs: 'Every side 15% weaker', built: { from: 'hauler', count: 4 },
    sides: all(0.85), blast: { damage: 70, wide: 26, rest: 14 },
  },
  {
    id: 'mirror', slot: 'shield', name: 'Mirror shield', gives: 'The side you pick with an arrow key throws half of each hit back', costs: 'No recharge while a side is picked', built: { from: 'mender', count: 3 },
    mirror: 0.5,
  },

  { id: 'coil', slot: 'coil', name: 'Standard coil', gives: 'Same damage at any time' },
  { id: 'breach', slot: 'coil', name: 'Breach coil', gives: '20% more damage to a bare hull', costs: '30% less to a shield', price: PRICE, against: { shield: 0.7, hull: 1.2 } },
  { id: 'patient', slot: 'coil', name: 'Patient coil', gives: 'A gun that waits hits harder, up to 50% after 5 s', costs: '20% less when you fire at once', price: PRICE, waits: { from: 0.8, to: 1.5, time: 5 } },
  { id: 'grudge', slot: 'coil', name: 'Grudge coil', gives: 'Hits one enemy harder and harder, up to 30% after 12 s', costs: 'Starts 20% weaker on each new one', price: PRICE, grudge: { from: 0.8, to: 1.3, time: 12 } },
  { id: 'frenzy', slot: 'coil', name: 'Frenzy coil', gives: 'A kill makes every gun ready at once', costs: '10% less damage', built: { from: 'skiff', count: 8 }, frenzy: { less: 0.9 } },
  { id: 'wrecker', slot: 'coil', name: 'Wrecker coil', gives: '40% more damage to an enemy with a part knocked out', costs: '10% less to all others', built: { from: 'leader', count: 4 }, wrecks: { more: 1.4, less: 0.9 } },
  { id: 'spite', slot: 'coil', name: 'Spite coil', gives: '35% more damage while one of your shield sides is below half', costs: '10% less while none is', built: { from: 'hauler', count: 4 }, spite: { more: 1.35, less: 0.9, below: 0.5 } },

  { id: 'weave', slot: 'weave', name: 'Standard weave', gives: 'A plain, solid hull' },
  { id: 'plated', slot: 'weave', name: 'Plated weave', gives: 'Hull 30% stronger', costs: '40% heavier: slow to speed up and to stop', price: PRICE, hull: 1.3, weight: 1.4 },
  { id: 'light', slot: 'weave', name: 'Light weave', gives: 'A third lighter: quick to speed up and to stop', costs: 'Hull 20% weaker', price: PRICE, hull: 0.8, weight: 0.65 },
  { id: 'braced', slot: 'weave', name: 'Braced weave', gives: 'Announced attacks do 40% less and knock nothing out', costs: 'All other hits do 20% more', price: PRICE, braced: { marked: 0.6, others: 1.2 } },
  { id: 'silk', slot: 'weave', name: 'Silk weave', gives: 'Enemies notice you late, and your first shots at one do 50% more', costs: 'Hull 20% weaker', built: { from: 'ray', count: 8 }, hull: 0.8, hidden: { notice: 0.5, more: 1.5, time: 1.5 } },
  { id: 'mending', slot: 'weave', name: 'Mending weave', gives: 'Repairs 1% of the hull a second in a fight', costs: 'Shields recharge half as fast', built: { from: 'mender', count: 3 }, mends: 0.01, slower: 0.5 },
  { id: 'phoenix', slot: 'weave', name: 'Phoenix weave', gives: 'Once in a fight you burst and fly on instead of being lost', costs: 'Hull 25% weaker', built: { from: 'jelly', count: 5 }, hull: 0.75, rise: { hull: 0.35, damage: 70, wide: 26 } },
];

export const SLOTS: ModuleSlot[] = ['engine', 'shield', 'coil', 'weave'];
const perSlot = <T,>(what: (slot: ModuleSlot) => T) => Object.fromEntries(SLOTS.map((slot) => [slot, what(slot)])) as Record<ModuleSlot, T>;
/** Each is called like its slot. */
export const STANDARD = perSlot((slot) => MODULES.find((m) => m.id === slot)!);
export const moduleOf = (id?: string | null) => MODULES.find((m) => m.id === id);
/** "Gyro", for places with little room. */
export const shortName = (module: Module) => module.name.split(' ')[0];

export type Fit = Record<ModuleSlot, Module>;
/** Ids of what is in the slots. What is missing or does not belong there is a standard one. */
export type FitIds = Partial<Record<ModuleSlot, string>>;
export const fitFrom = (ids: FitIds = {}): Fit => perSlot((slot) => {
  const found = moduleOf(ids[slot]);
  return found?.slot === slot ? found : STANDARD[slot];
});

export const owns = (progress: ZoneProgress, module: Module) => module === STANDARD[module.slot] || progress.modules.includes(module.id);
/** What the ship in flight has in its slots. */
export const fitOf = (progress: ZoneProgress): Fit => fitFrom(progress.fits[progress.classId]);

/** Puts something that the pilot has into its slot. The other hulls keep theirs. */
export function fitModule(progress: ZoneProgress, module: Module): boolean {
  if (!owns(progress, module)) return false;
  progress.fits[progress.classId] = { ...progress.fits[progress.classId], [module.slot]: module.id };
  return true;
}

export const priceText = ({ price, built }: Module) => (built ? `${built.count} ${MOBS[built.from].drop}` : `${price} credits`);

/** What is still missing to buy or build one, or null. */
export function missing(progress: ZoneProgress, { price = 0, built }: Module): string | null {
  if (built) {
    const more = built.count - (progress.materials[built.from] ?? 0);
    return more > 0 ? `You need ${more} more ${MOBS[built.from].drop}. ${MOBS[built.from].name}s leave it behind` : null;
  }
  return progress.credits < price ? `You need ${price - progress.credits} more credits` : null;
}

/** Buys or builds one. */
export function acquire(progress: ZoneProgress, module: Module): boolean {
  if (owns(progress, module) || missing(progress, module)) return false;
  const { price = 0, built } = module;
  if (built) progress.materials[built.from]! -= built.count;
  else progress.credits -= price;
  progress.modules.push(module.id);
  return true;
}

/** What the pilot can build from a material and has not built yet. All that are built from one material take the same amount. */
export const wanting = (progress: ZoneProgress, kind: MobKind) => MODULES.filter((m) => m.built?.from === kind && !owns(progress, m));

/** One that the pilot does not have, as an enemy of this kind leaves it behind: sold at the outpost, or built from what this kind drops. */
export function rollModule(progress: ZoneProgress, kind: MobKind): Module | undefined {
  const fresh = MODULES.filter((m) => !owns(progress, m) && (!m.built || m.built.from === kind));
  return fresh[Math.floor(Math.random() * fresh.length)];
}

/** Credits for one that the pilot has already. */
export const SPARE = 40;
/** Credits for a piece of gear from before there were slots. */
const TRADED = PRICE;

/**
 * Drops whatever does not belong into a save. All four used to be pieces of gear that only made numbers bigger.
 * Whoever still has some gets credits for them, enough for one of the new ones each.
 */
export function tidyModules(progress: ZoneProgress) {
  const plain = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
  progress.modules = Array.isArray(progress.modules) ? [...new Set(progress.modules)].filter((id) => moduleOf(id)) : [];
  progress.fits = plain(progress.fits) ? progress.fits : {};
  Object.keys(progress.fits).forEach((classId) => {
    const fit = fitFrom(progress.fits[classId]);
    progress.fits[classId] = perSlot((slot) => (owns(progress, fit[slot]) ? fit[slot].id : slot));
  });
  const materials = Object.entries(progress.materials ?? {}).filter(([kind, count]) => kind in MOBS && Number.isFinite(count) && count! > 0);
  progress.materials = Object.fromEntries(materials) as ZoneProgress['materials'];
  const old = progress as { gear?: Record<string, unknown> };
  const worth = TRADED * ['weapon', 'hull', 'engine', 'shield'].filter((slot) => plain(old.gear) && old.gear[slot]).length;
  delete old.gear;
  if (!worth) return;
  progress.credits += worth;
  progress.traded = (progress.traded ?? 0) + worth;
}
