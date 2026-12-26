/** What a hero can buy at the home base. Every item has three grades, and a ship has room for four. What the rare camps drop is in relics.ts. */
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
  /** Share of the hull that is repaired every second, also in a fight. */
  repair: number;
  /** A side of the shield that collapses comes back with this share, and how many seconds that takes to load. */
  rescue: number;
  rescueWait: number;
  /** Share of every hit that goes back to whoever fired. */
  reflect: number;
  /** Abilities are ready this much sooner. */
  cool: number;
  /** Friendly ships around it do this much more damage, and take this much less. */
  banner: number;
  guard: number;
  /** Damage of the torpedo in the extra tube. */
  tube: number;
  /** Metres of a phase jump, and seconds until the next one. */
  phase: number;
  phaseWait: number;
  /** More credits for ships that it helps to destroy. */
  loot: number;
  /** Crystal comes out faster, and there is more room for it. */
  dig: number;
  /** Only relics have these: the ultimate and Rally are ready sooner, more experience, hull that comes back in need, hits that jump on, and crystal for every ship destroyed. */
  echo: number;
  learn: number;
  heart: number;
  twin: number;
  crown: number;
}
export const NOTHING: Effects = {
  hull: 0, shield: 0, recharge: 0, damage: 0, loader: 0, reach: 0, siege: 0, repair: 0, rescue: 0, rescueWait: 0, reflect: 0, cool: 0, banner: 0, guard: 0, tube: 0, phase: 0, phaseWait: 0, loot: 0, dig: 0,
  echo: 0, learn: 0, heart: 0, twin: 0, crown: 0,
};

type Three = [number, number, number];
export interface Item {
  id: string;
  name: string;
  group: 'Attack' | 'Defence' | 'Command';
  /** What it does at a grade, for the shop. */
  text: (grade: number) => string;
  prices: Three;
  gives: Partial<Record<keyof Effects, Three>>;
  /** Only for these ships. */
  only?: string[];
}

const pc = (share: number) => `${Math.round(share * 100)}%`;
const item = (id: string, name: string, group: Item['group'], prices: Three, gives: Item['gives'], text: (at: (effect: keyof Effects) => number) => string, only?: string[]): Item => ({
  id, name, group, prices, gives, only, text: (grade) => text((effect) => gives[effect]![grade - 1]),
});

export const ITEMS: Item[] = [
  item('optics', 'Focused optics', 'Attack', [400, 550, 750], { damage: [0.12, 0.22, 0.32] }, (n) => `All your damage up by ${pc(n('damage'))}`),
  item('loader', 'Quick loader', 'Attack', [400, 550, 750], { loader: [0.12, 0.22, 0.32] }, (n) => `Guns reload ${pc(n('loader'))} faster`),
  item('sights', 'Long sights', 'Attack', [300, 400, 550], { reach: [0.1, 0.17, 0.25] }, (n) => `Guns reach ${pc(n('reach'))} further`),
  item('siege', 'Siege accelerator', 'Attack', [350, 450, 600], { siege: [0.4, 0.75, 1.15] }, (n) => `${pc(n('siege'))} more damage to stations and battleships`),
  item('tube', 'Stall torpedo', 'Attack', [450, 600, 800], { tube: [130, 200, 290] }, (n) => `A torpedo ahead: ${n('tube')} damage to a bare hull, and it stops the engines`),
  item('plating', 'Layered hull', 'Defence', [350, 500, 700], { hull: [0.18, 0.32, 0.46] }, (n) => `${pc(n('hull'))} more hull`),
  item('bank', 'Shield bank', 'Defence', [350, 500, 700], { shield: [0.18, 0.32, 0.46] }, (n) => `${pc(n('shield'))} more on all four shield sides`),
  item('rescue', 'Emergency capacitor', 'Defence', [350, 500, 700], { rescue: [0.5, 0.7, 0.9], rescueWait: [45, 36, 28] }, (n) => `A shield side that collapses comes back with ${pc(n('rescue'))}, once in ${n('rescueWait')} s`),
  item('mirror', 'Reflective plating', 'Defence', [400, 550, 750], { reflect: [0.14, 0.24, 0.35] }, (n) => `${pc(n('reflect'))} of every hit on you also hits whoever fired`),
  item('crew', 'Repair crew', 'Defence', [350, 450, 600], { repair: [0.005, 0.009, 0.013] }, (n) => `Repairs ${(n('repair') * 100).toFixed(1)}% of the hull every second, also in a fight`),
  item('banner', "Admiral's standard", 'Command', [350, 500, 700], { banner: [0.1, 0.17, 0.25], guard: [0.04, 0.07, 0.1] }, (n) => `Friendly ships within 90 m do ${pc(n('banner'))} more damage and take ${pc(n('guard'))} less`),
  item('core', 'Cold core', 'Command', [350, 500, 700], { cool: [0.12, 0.2, 0.28] }, (n) => `E, Q, R and F are ready ${pc(n('cool'))} sooner`),
  item('phase', 'Phase drive', 'Command', [350, 450, 600], { phase: [34, 44, 55], phaseWait: [42, 34, 26] }, (n) => `V jumps ${n('phase')} m ahead, and for a second nothing hits you. Once in ${n('phaseWait')} s`),
  item('loot', 'Salvage computer', 'Command', [300, 400, 550], { loot: [0.3, 0.55, 0.85] }, (n) => `${pc(n('loot'))} more credits for every enemy you help to destroy`),
  item('dig', 'Mining overcharger', 'Command', [350, 450, 600], { dig: [0.25, 0.45, 0.7] }, (n) => `Takes crystal ${pc(n('dig'))} faster and has ${pc(n('dig'))} more room for it`, ['works_mason', 'raider_magpie']),
];
/** What the shop has for this ship. */
export const itemsFor = (classId: string) => ITEMS.filter((i) => !i.only || i.only.includes(classId));
export const itemById = (id: string) => ITEMS.find((i) => i.id === id)!;
export const ROOM = 4;
export const GRADES = ['I', 'II', 'III'];

export interface Owned { id: string; grade: number }

export function effectsOf(owned: Owned[], more: Partial<Effects> = {}): Effects {
  const sum = { ...NOTHING, ...more };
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
