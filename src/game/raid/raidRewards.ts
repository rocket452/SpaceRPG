/** Ties the raids to Haven Reach: gear found there helps here, and a victory here gives something for there. */
import { type Module, MODULES, moduleOf, owns } from '../zone/modules';
import { GEAR, GearSlot, RARITY } from '../zone/zoneData';
import { GearPiece, loadProgress, newProgress, saveProgress } from '../zone/zoneProgress';
import type { Difficulty } from './crewData';

export type GearBonus = Record<GearSlot, number>;

const QUALITY: Record<Difficulty, number> = { easy: 0.8, normal: 1, hard: 1.2 };
const CREDITS: Record<Difficulty, number> = { easy: 300, normal: 450, hard: 600 };

/** In a raid, gear counts for half, so that flying well always matters more. */
export function gearBonus(): GearBonus {
  const gear = loadProgress()?.gear ?? {};
  return Object.fromEntries((Object.keys(GEAR) as GearSlot[]).map((slot) => [slot, (gear[slot]?.bonus ?? 0) / 2])) as GearBonus;
}

/** A piece of gear, an engine or shield for the slots in Haven Reach, or credits for those who have all of them. */
export interface Reward {
  piece?: GearPiece;
  module?: Module;
  credits?: number;
}

const progressNow = () => loadProgress() ?? newProgress('vector_dragoon');

/** Three things to choose one from. `name` is the rarity that a raid gives, see RARITY. */
export function rollRewards(difficulty: Difficulty, name: string): Reward[] {
  const rarity = RARITY.findIndex((r) => r.name === name);
  const progress = progressNow();
  const pieces = (Object.keys(GEAR) as GearSlot[]).map((slot): Reward => {
    const bonus = (2.5 + 1.1 * progress.level) * RARITY[rarity].factor * QUALITY[difficulty] * (0.92 + Math.random() * 0.16);
    return { piece: { slot, rarity, bonus: Math.round(bonus) / 100 } };
  });
  const fresh = MODULES.filter((m) => !owns(progress, m));
  const module = fresh[Math.floor(Math.random() * fresh.length)];
  return [...pieces, module ? { module } : { credits: CREDITS[difficulty] }];
}

/** What is fitted now in the slot of a piece. */
export const fitted = (piece?: GearPiece): GearPiece | undefined => piece && loadProgress()?.gear[piece.slot];

export function takeReward({ piece, module, credits = 0 }: Reward) {
  const progress = progressNow();
  if (piece) progress.gear[piece.slot] = piece;
  if (moduleOf(module?.id) && !owns(progress, module!)) progress.modules.push(module!.id);
  progress.credits += credits;
  saveProgress(progress);
}
