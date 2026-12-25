/** What a player keeps from the raids between visits. */
import type { Difficulty, Role } from './crewData';

export interface RaidRecord {
  role: Role;
  difficulty: Difficulty;
  wins: number;
  /** Fastest victory in seconds, by difficulty. */
  best: Partial<Record<Difficulty, number>>;
  /** The nose follows the mouse without holding its right button. */
  alwaysSteer: boolean;
}

/** The pilot's habits count for every raid, victories for each one. */
const PILOT = 'spacerpg.pilot.v1';
const key = (raid: string) => `spacerpg.${raid}.v1`;
const read = (name: string) => JSON.parse(localStorage.getItem(name) ?? '{}');

export function loadRecord(raid: string): RaidRecord {
  const fresh: RaidRecord = { role: 'dps', difficulty: 'easy', wins: 0, best: {}, alwaysSteer: false };
  try {
    return { ...fresh, ...read(key(raid)), ...read(PILOT) };
  } catch {
    return fresh; // no storage, or something else wrote there
  }
}

export function saveRecord(raid: string, { wins, best, ...habits }: RaidRecord) {
  try {
    localStorage.setItem(key(raid), JSON.stringify({ wins, best }));
    localStorage.setItem(PILOT, JSON.stringify(habits));
  } catch {
    // Private windows have no storage: the record then lasts until the page is closed
  }
}
