/** What a hero can buy at the home base. Every item has three grades, and a ship has room for four. */
import type { Weapon } from '../../types';

/** Everything adds up. Shares, unless it says something else. */
export interface Effects {
  hull: number;
  shield: number;
  /** Shields recharge this much faster. */
  recharge: number;
  damage: number;
  /** Guns reload this much faster. */
  loader: number;
  reach: number;
  /** More damage against stations and big ships. */
  siege: number;
  /** Share of the damage that comes back as hull. */
  salvage: number;
  /** Share of the hull that is repaired every second, also in a fight. */
  repair: number;
  /** Abilities are ready this much sooner. */
  cool: number;
  /** Friendly ships around it do this much more damage. */
  banner: number;
  /** Damage of the torpedo in the extra tube. */
  tube: number;
}
export const NOTHING: Effects = { hull: 0, shield: 0, recharge: 0, damage: 0, loader: 0, reach: 0, siege: 0, salvage: 0, repair: 0, cool: 0, banner: 0, tube: 0 };

export interface Item {
  id: string;
  name: string;
  group: 'Attack' | 'Defence' | 'Fleet';
  /** What it does at a grade, for the shop. */
  text: (grade: number) => string;
  prices: [number, number, number];
  gives: Partial<Record<keyof Effects, [number, number, number]>>;
}

const percent = (share: number) => `${Math.round(share * 100)}%`;
const item = (id: string, name: string, group: Item['group'], prices: Item['prices'], gives: Item['gives'], say: (n: string) => string): Item => ({
  id, name, group, prices, gives,
  text: (grade) => {
    const [effect, values] = Object.entries(gives)[0] as [keyof Effects, [number, number, number]];
    const value = values[grade - 1];
    return say(effect === 'tube' ? String(value) : effect === 'repair' ? `${(value * 100).toFixed(1)}%` : percent(value));
  },
});

export const ITEMS: Item[] = [
  item('optics', 'Focused optics', 'Attack', [400, 550, 750], { damage: [0.12, 0.22, 0.32] }, (n) => `Guns and plasma do ${n} more damage`),
  item('loader', 'Quick loader', 'Attack', [400, 550, 750], { loader: [0.12, 0.22, 0.32] }, (n) => `Guns reload ${n} faster`),
  item('sights', 'Long sights', 'Attack', [300, 400, 550], { reach: [0.1, 0.17, 0.25] }, (n) => `Guns reach ${n} further`),
  item('charges', 'Breach charges', 'Attack', [350, 450, 600], { siege: [0.35, 0.65, 1] }, (n) => `${n} more damage to stations and battleships`),
  item('tube', 'Stall torpedo', 'Attack', [450, 600, 800], { tube: [130, 200, 290] }, (n) => `A torpedo ahead: ${n} damage to a bare hull, and it stops the engines`),
  item('plating', 'Layered hull', 'Defence', [350, 500, 700], { hull: [0.18, 0.32, 0.46] }, (n) => `${n} more hull`),
  item('bank', 'Shield bank', 'Defence', [350, 500, 700], { shield: [0.18, 0.32, 0.46] }, (n) => `${n} more on all four shield sides`),
  item('capacitor', 'Fast capacitor', 'Defence', [300, 400, 550], { recharge: [0.5, 0.9, 1.4] }, (n) => `Shields recharge ${n} faster`),
  item('crew', 'Repair crew', 'Defence', [350, 450, 600], { repair: [0.005, 0.009, 0.013] }, (n) => `Repairs ${n} of the hull every second, also in a fight`),
  item('salvage', 'Salvage lines', 'Defence', [400, 550, 750], { salvage: [0.1, 0.17, 0.25] }, (n) => `${n} of your damage comes back as hull`),
  item('core', 'Cold core', 'Fleet', [350, 500, 700], { cool: [0.14, 0.24, 0.35] }, (n) => `E, Q and R are ready ${n} sooner`),
  item('banner', 'Flag bridge', 'Fleet', [350, 500, 700], { banner: [0.1, 0.17, 0.25] }, (n) => `Friendly ships within 90 m do ${n} more damage`),
];
export const itemById = (id: string) => ITEMS.find((i) => i.id === id)!;
export const ROOM = 4;
export const GRADES = ['I', 'II', 'III'];

export interface Owned { id: string; grade: number }

export function effectsOf(owned: Owned[]): Effects {
  const sum = { ...NOTHING };
  owned.forEach(({ id, grade }) => {
    Object.entries(itemById(id).gives).forEach(([effect, values]) => (sum[effect as keyof Effects] += values![grade - 1]));
  });
  return sum;
}

/** What the next grade costs, or null if there is none or no room for a new item. */
export function priceOf(owned: Owned[], item: Item): number | null {
  const have = owned.find((o) => o.id === item.id);
  if (have) return have.grade < 3 ? item.prices[have.grade] : null;
  return owned.length < ROOM ? item.prices[0] : null;
}

/** The extra weapon of the stall torpedo. */
export const tube = (damage: number, reach: number): Weapon => ({
  id: 'war_tube', name: 'Stall torpedo', type: 'stall_torpedo', firingArc: 'forward_90', baseDamage: damage, cooldown: 9, currentCooldown: 0, energyCost: 0, range: Math.round(62 * reach),
  color: '#eab308', isTorpedo: true, soundName: 'torpedo', localFacingAngle: 0, arcAngleDegrees: 70, guided: { speed: 34, turn: 42, life: 3.2 }, disables: 'engines',
});
