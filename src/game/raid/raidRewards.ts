/** Ties the raids to Haven Reach: a victory here gives something for there. */
import { type Module, MODULES, owns } from '../zone/modules';
import { loadProgress, newProgress, saveProgress } from '../zone/zoneProgress';
import type { Difficulty } from './crewData';

/** Less than a part costs at the outpost, except on the highest level: the things to find should tempt as well. */
const CREDITS: Record<Difficulty, number> = { easy: 150, normal: 250, hard: 350 };

/** Something for the slots of a ship, or credits. */
export interface Reward {
  module?: Module;
  credits?: number;
}

const progressNow = () => loadProgress() ?? newProgress('vector_dragoon');

/** Up to three things to choose one from. Nobody is offered what they have already. */
export function rollRewards(difficulty: Difficulty): Reward[] {
  const progress = progressNow();
  const news = MODULES.filter((m) => !owns(progress, m));
  const parts = Array.from({ length: Math.min(2, news.length) }, () => news.splice(Math.floor(Math.random() * news.length), 1)[0]);
  return [...parts.map((module) => ({ module })), { credits: CREDITS[difficulty] }];
}

export function takeReward({ module, credits = 0 }: Reward) {
  const progress = progressNow();
  if (module && !owns(progress, module)) progress.modules.push(module.id);
  progress.credits += credits;
  saveProgress(progress);
}
