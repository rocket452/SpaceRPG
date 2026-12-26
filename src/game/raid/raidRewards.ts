/** Ties the raids to Haven Reach: a victory here gives something for there. */
import { has, take } from '../zone/arsenal';
import { type Module, MODULES, owns } from '../zone/modules';
import { ALL_WEAPONS, type YardWeapon } from '../zone/shipyard';
import { loadProgress, newProgress, saveProgress } from '../zone/zoneProgress';
import type { Difficulty } from './crewData';

/** Less than a part costs at the outpost, except on the highest level: the things to find should tempt as well. */
const CREDITS: Record<Difficulty, number> = { easy: 150, normal: 250, hard: 350 };

/** Something for the slots of a ship, a weapon, or credits. */
export interface Reward {
  module?: Module;
  weapon?: YardWeapon;
  credits?: number;
}

const progressNow = () => loadProgress() ?? newProgress('vector_dragoon');
const any = <T,>(list: T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

/** Up to three things to choose one from. Nobody is offered what they have already. */
export function rollRewards(difficulty: Difficulty): Reward[] {
  const progress = progressNow();
  const module = any(MODULES.filter((m) => !owns(progress, m)));
  const weapon = any(ALL_WEAPONS.filter((w) => !has(progress, w)));
  return [...(module ? [{ module }] : []), ...(weapon ? [{ weapon }] : []), { credits: CREDITS[difficulty] }];
}

export function takeReward({ module, weapon, credits = 0 }: Reward) {
  const progress = progressNow();
  if (module && !owns(progress, module)) progress.modules.push(module.id);
  if (weapon) take(progress, weapon);
  progress.credits += credits;
  saveProgress(progress);
}
