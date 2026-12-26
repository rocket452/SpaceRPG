/** What heroes get for what they do. Everything that pays experience or credits is in here, so that it can be compared, and shown on the big map. */
import { clamp } from './craft';
import type { Hero } from './heroes';

export const REWARD = {
  /** The other captain: experience and credits, more for each of their levels, for the last hit and for having been there. */
  captain: { xp: 90, level: 20, last: [150, 25] as [number, number], near: [80, 10] as [number, number] },
  /** For every level that the loser was above the winner, up to so many. */
  above: { xp: 45, credits: 40, most: 4 },
  /** For every ship or captain that the loser destroyed since it was last shot down, up to so many. */
  bounty: { xp: 8, credits: 22, most: 12, from: 4 },
  /** Fighting beside one of the own stations, and how close that is. */
  defence: { more: 0.35, reach: 120 },
  /** Wild ones teach less for every level that a hero is above this many times their own, but never less than the last number. */
  weak: { ease: 3, off: 0.12, least: 0.35 },
};

/** The share of its experience that a creature of this level still teaches this hero. */
export const worthFor = (hero: Hero, level: number) => clamp(1 - REWARD.weak.off * (hero.level - level - REWARD.weak.ease), REWARD.weak.least, 1);

export const bountyOn = (hero: Hero) => (hero.streak < REWARD.bounty.from ? 0 : Math.min(hero.streak, REWARD.bounty.most));

/** What a winner gets for the loser. */
export function prizeFor(winner: Hero, loser: Hero, last: boolean): { xp: number; credits: number } {
  const { captain, above, bounty } = REWARD;
  const up = clamp(loser.level - winner.level, 0, above.most);
  const streak = bountyOn(loser);
  const [base, more] = last ? captain.last : captain.near;
  return { xp: captain.xp + captain.level * loser.level + above.xp * up + bounty.xp * streak, credits: base + more * loser.level + above.credits * up + bounty.credits * streak };
}
