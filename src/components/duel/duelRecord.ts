import type { LoadoutId, SkillId } from '../../game/duel/duelData';

export interface DuelRecord { loadout: LoadoutId; skill: SkillId; won: Partial<Record<SkillId, number>> }

const KEY = 'spacerpg.duel.v1';
const FRESH: DuelRecord = { loadout: 'broadside', skill: 'easy', won: {} };

export function loadDuel(): DuelRecord {
  try {
    return { ...FRESH, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return FRESH;
  }
}

export function saveDuel(record: DuelRecord) {
  try {
    localStorage.setItem(KEY, JSON.stringify(record));
  } catch { /* storage can be blocked, then the choice lasts until the page closes */ }
}
