/**
 * What a hero can buy at the home base. Every item has three grades, and a ship has room for four. What the rare camps drop is in relics.ts.
 * Items only ever make a ship better at something: none of them brings a gun or a key of its own. Those belong to the ship.
 */

/** Everything adds up. Shares, unless it says something else. */
export interface Effects {
  hangars: number;
  fabricator: number;
  matrix: number;
  antenna: number;
  heavy: number;
  network: number;
  nanites: number;
  fuel: number;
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
  /** Seconds until the next hit on a bare hull stops the engines. */
  stall: number;
  /** Seconds in which nothing hits it, once the hull was hit, and seconds until that works again. */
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
  hangars: 0, fabricator: 0, matrix: 0, antenna: 0, heavy: 0, network: 0, nanites: 0, fuel: 0,
  hull: 0, shield: 0, recharge: 0, damage: 0, loader: 0, reach: 0, siege: 0, repair: 0, rescue: 0, rescueWait: 0, reflect: 0, cool: 0, banner: 0, guard: 0, stall: 0, phase: 0, phaseWait: 0, loot: 0, dig: 0,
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
  item('stall', 'Stall rounds', 'Attack', [350, 450, 600], { stall: [13, 10, 7] }, (n) => `Once in ${n('stall')} s, your hit on a bare hull also stops the engines`),
  item('plating', 'Layered hull', 'Defence', [350, 500, 700], { hull: [0.18, 0.32, 0.46] }, (n) => `${pc(n('hull'))} more hull`),
  item('bank', 'Shield bank', 'Defence', [350, 500, 700], { shield: [0.18, 0.32, 0.46] }, (n) => `${pc(n('shield'))} more on all four shield sides`),
  item('rescue', 'Emergency capacitor', 'Defence', [350, 500, 700], { rescue: [0.5, 0.7, 0.9], rescueWait: [45, 36, 28] }, (n) => `A shield side that collapses comes back with ${pc(n('rescue'))}, once in ${n('rescueWait')} s`),
  item('mirror', 'Reflective plating', 'Defence', [400, 550, 750], { reflect: [0.14, 0.24, 0.35] }, (n) => `${pc(n('reflect'))} of every hit on you also hits whoever fired`),
  item('crew', 'Repair crew', 'Defence', [350, 450, 600], { repair: [0.005, 0.009, 0.013] }, (n) => `Repairs ${(n('repair') * 100).toFixed(1)}% of the hull every second, also in a fight`),
  item('banner', "Admiral's standard", 'Command', [350, 500, 700], { banner: [0.1, 0.17, 0.25], guard: [0.04, 0.07, 0.1] }, (n) => `Friendly ships within 90 m do ${pc(n('banner'))} more damage and take ${pc(n('guard'))} less`),
  item('core', 'Cold core', 'Command', [350, 500, 700], { cool: [0.12, 0.2, 0.28] }, (n) => `E, Q, R and F are ready ${pc(n('cool'))} sooner`),
  item('phase', 'Phase drive', 'Command', [350, 450, 600], { phase: [1.4, 1.9, 2.4], phaseWait: [30, 25, 20] }, (n) => `When your hull is hit, nothing hits you for the next ${n('phase')} s. Once in ${n('phaseWait')} s`),
  item('loot', 'Salvage computer', 'Command', [300, 400, 550], { loot: [0.3, 0.55, 0.85] }, (n) => `${pc(n('loot'))} more credits for every enemy you help to destroy`),
  item('hangars', 'Expanded Hangars', 'Command', [650, 800, 950], { hangars: [2, 3, 4] }, n => `+${n('hangars')} interceptors`, ['carrier_osprey']),
  item('fabricator', 'Advanced Fabricator', 'Command', [500, 600, 700], { fabricator: [0.35, 0.55, 0.8] }, n => `Replace lost drones ${pc(n('fabricator'))} faster`, ['carrier_osprey', 'drone_tender']),
  item('matrix', 'Drone Shield Matrix', 'Defence', [450, 550, 650], { matrix: [0.4, 0.65, 0.9] }, n => `+${pc(n('matrix'))} drone shields`, ['carrier_osprey']),
  item('antenna', 'Long-Range Antenna', 'Command', [400, 600, 800], { antenna: [45, 60, 75] }, n => `+${n('antenna')} m command and return range`, ['carrier_osprey']),
  item('heavy', 'Heavy Torpedoes', 'Attack', [700, 850, 1000], { heavy: [0.35, 0.55, 0.75] }, n => `Bombers deal ${pc(n('heavy'))} more station damage`, ['carrier_osprey']),
  item('network', 'Targeting Network', 'Attack', [600, 700, 800], { network: [0.15, 0.22, 0.3] }, n => `+${pc(n('network'))} drone damage on your selected target`, ['carrier_osprey', 'drone_tender']),
  item('nanites', 'Repair Nanites', 'Defence', [450, 600, 750], { nanites: [1, 1.5, 2] }, n => `Docked drones repair at ${1 + n('nanites')}× speed`, ['carrier_osprey']),
  item('fuel', 'Reserve Fuel Cells', 'Command', [500, 650, 800], { fuel: [0.2, 0.3, 0.4] }, n => `+${pc(n('fuel'))} drone speed`, ['carrier_osprey']),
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
