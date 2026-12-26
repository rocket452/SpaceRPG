/** What the Relic Keepers guard: one of a kind each. A ship carries one of them, beside the items from the shop, and nobody can buy them. */
import type { Effects } from './items';
import type { Hero } from './heroes';

export interface Relic {
  id: string;
  name: string;
  text: string;
  gives: Partial<Effects>;
}

/** The Pirate Crown: crystal for the fleet. The Glass Heart: below this share of the hull, and seconds until the next time. The Twin Lens: metres to the second enemy. */
export const RELIC = { crown: 25, low: 0.25, heartWait: 120, twin: 32 };

export const RELICS: Relic[] = [
  { id: 'heart', name: 'Glass Heart', text: `Below ${RELIC.low * 100}% hull, half of your hull comes back at once. Once in ${RELIC.heartWait / 60} minutes`, gives: { heart: 0.5 } },
  { id: 'lens', name: 'Twin Lens', text: `Your guns also hit a second enemy within ${RELIC.twin} m of the first, for 40% of the damage`, gives: { twin: 0.4 } },
  { id: 'bell', name: 'Echo Bell', text: 'Your ultimate is ready 35% sooner', gives: { echo: 0.35 } },
  { id: 'crown', name: 'Pirate Crown', text: `Every ship you destroy brings your fleet ${RELIC.crown} crystal`, gives: { crown: RELIC.crown } },
  { id: 'lamp', name: "Warden's Lamp", text: '25% more experience from everything', gives: { learn: 0.25 } },
];
export const relicById = (id: string) => RELICS.find((r) => r.id === id)!;

/** One that the hero does not have yet, or null once it has them all. */
export function nextRelic(hero: Hero): Relic | null {
  const left = RELICS.filter((r) => !hero.relics.includes(r.id));
  return left[Math.floor(Math.random() * left.length)] ?? null;
}
