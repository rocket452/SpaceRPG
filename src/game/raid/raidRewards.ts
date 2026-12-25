/** Ties the raids to Haven Reach: gear found there helps here, and a victory here gives better gear there. */
import { GEAR, GearSlot, RARITY } from '../zone/zoneData';
import { GearPiece, loadProgress, newProgress, saveProgress } from '../zone/zoneProgress';
import type { Difficulty } from './crewData';

export type GearBonus = Record<GearSlot, number>;

const QUALITY: Record<Difficulty, number> = { easy: 0.8, normal: 1, hard: 1.2 };

/** In a raid, gear counts for half, so that flying well always matters more. */
export function gearBonus(): GearBonus {
  const gear = loadProgress()?.gear ?? {};
  return Object.fromEntries((Object.keys(GEAR) as GearSlot[]).map((slot) => [slot, (gear[slot]?.bonus ?? 0) / 2])) as GearBonus;
}

/** Three pieces to choose one from. `name` is the rarity that a raid gives, see RARITY. */
export function rollRewards(difficulty: Difficulty, name: string): GearPiece[] {
  const rarity = RARITY.findIndex((r) => r.name === name);
  const level = loadProgress()?.level ?? 1;
  return (Object.keys(GEAR) as GearSlot[])
    .map((slot) => ({ slot, luck: Math.random() }))
    .sort((a, b) => a.luck - b.luck)
    .slice(0, 3)
    .map(({ slot }) => {
      const bonus = (2.5 + 1.1 * level) * RARITY[rarity].factor * QUALITY[difficulty] * (0.92 + Math.random() * 0.16) * (slot === 'engine' ? 0.6 : 1);
      return { slot, rarity, bonus: Math.round(bonus) / 100 };
    });
}

/** What is fitted now in the slot of a piece. */
export const fitted = (piece: GearPiece): GearPiece | undefined => loadProgress()?.gear[piece.slot];

export function takeReward(piece: GearPiece) {
  const progress = loadProgress() ?? newProgress('vector_dragoon');
  progress.gear[piece.slot] = piece;
  saveProgress(progress);
}
