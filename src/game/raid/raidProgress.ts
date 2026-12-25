/** What a player keeps from the raid between visits. */
import type { Difficulty, Role } from './raidData';

export interface RaidRecord {
  role: Role;
  difficulty: Difficulty;
  wins: number;
  /** Fastest victory in seconds, by difficulty. */
  best: Partial<Record<Difficulty, number>>;
  /** The nose follows the mouse without holding its right button. */
  alwaysSteer: boolean;
}

const KEY = 'spacerpg.hollowSun.v1';

export function loadRecord(): RaidRecord {
  const fresh: RaidRecord = { role: 'dps', difficulty: 'easy', wins: 0, best: {}, alwaysSteer: false };
  try {
    return { ...fresh, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return fresh; // no storage, or something else wrote there
  }
}

export function saveRecord(record: RaidRecord) {
  try {
    localStorage.setItem(KEY, JSON.stringify(record));
  } catch {
    // Private windows have no storage: the record then lasts until the page is closed
  }
}
