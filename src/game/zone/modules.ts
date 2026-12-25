/**
 * What goes into the engine slot and the shield slot of a ship.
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

export type ModuleSlot = 'engine' | 'shield';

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
  { id: 'spring', slot: 'shield', name: 'Spring shield', gives: 'Recharges 2.5 times as fast', costs: 'Every side 30% weaker', price: PRICE, sides: all(0.7), recharge: 2.5 },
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
];

export const STANDARD: Record<ModuleSlot, Module> = { engine: MODULES.find((m) => m.id === 'engine')!, shield: MODULES.find((m) => m.id === 'shield')! };
export const SLOTS: ModuleSlot[] = ['engine', 'shield'];
export const moduleOf = (id?: string | null) => MODULES.find((m) => m.id === id);
/** "Gyro", for places with little room. */
export const shortName = (module: Module) => module.name.split(' ')[0];

export type Fit = Record<ModuleSlot, Module>;
/** Ids of what is in the two slots. What is missing or does not belong there is a standard one. */
export type FitIds = Partial<Record<ModuleSlot, string>>;
export const fitFrom = (ids: FitIds = {}): Fit => {
  const get = (slot: ModuleSlot) => {
    const found = moduleOf(ids[slot]);
    return found?.slot === slot ? found : STANDARD[slot];
  };
  return { engine: get('engine'), shield: get('shield') };
};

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

/** What the pilot can build from a material and has not built yet. */
export const wanting = (progress: ZoneProgress, kind: MobKind) => MODULES.find((m) => m.built?.from === kind && !owns(progress, m));

/** What an engine or shield from before there were slots is worth now. */
const TRADED = PRICE;

/**
 * Drops whatever does not belong into a save. Engines and shields used to be pieces of gear that only made numbers bigger.
 * Whoever still has them gets credits for them, enough for one of the new ones each.
 */
export function tidyModules(progress: ZoneProgress) {
  const plain = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
  progress.modules = Array.isArray(progress.modules) ? [...new Set(progress.modules)].filter((id) => moduleOf(id)) : [];
  progress.fits = plain(progress.fits) ? progress.fits : {};
  Object.keys(progress.fits).forEach((classId) => {
    const { engine, shield } = fitFrom(progress.fits[classId]);
    progress.fits[classId] = { engine: owns(progress, engine) ? engine.id : 'engine', shield: owns(progress, shield) ? shield.id : 'shield' };
  });
  const materials = Object.entries(progress.materials ?? {}).filter(([kind, count]) => kind in MOBS && Number.isFinite(count) && count! > 0);
  progress.materials = Object.fromEntries(materials) as ZoneProgress['materials'];
  const old = progress.gear as Record<string, unknown>;
  SLOTS.filter((slot) => old[slot]).forEach((slot) => {
    delete old[slot];
    progress.credits += TRADED;
    progress.traded = (progress.traded ?? 0) + TRADED;
  });
}
