/** What a player keeps between visits to the hunting zone. */
import { type FitIds, SPARE, tidyModules } from './modules';
import { AreaId, CONTRACTS, ContractDef, MobKind, xpToNext, ZONE_TUNING, zoneShipFor } from './zoneData';

export interface ZoneProgress {
  classId: string;
  level: number;
  xp: number;
  credits: number;
  materials: Partial<Record<MobKind, number>>;
  /** Engines, shields, coils and weaves that the pilot has besides the standard ones, and which hull has which of them in its slots, see modules.ts. */
  modules: string[];
  fits: Record<string, FitIds>;
  /** Credits that came for weapons and gear from before ships had fixed guns, until the pilot was told. */
  traded?: number;
  /** Knows about the slots for them. */
  taughtSlots?: boolean;
  contracts: { id: string; have: number }[];
  /** Contracts finished, the most recent last. */
  finished: string[];
  kills: number;
  /** Kinds met and areas visited, for first-time hints. */
  met: MobKind[];
  /** Knows what a broken side is good for, see parts.ts. */
  taughtParts?: boolean;
  visited: AreaId[];
}

const KEY = 'spacerpg.zone.v1';
const ACTIVE_CONTRACTS = 2;

export function newProgress(classId: string): ZoneProgress {
  const progress: ZoneProgress = {
    classId, level: 1, xp: 0, credits: 0, materials: {}, modules: [], fits: {}, contracts: [], finished: [], kills: 0, met: [], visited: [],
  };
  refillContracts(progress);
  return progress;
}

export const contractDef = (id: string) => CONTRACTS.find((c) => c.id === id);
export const contractXp = (def: ContractDef, level: number) =>
  Math.round((def.xp * (1 + ZONE_TUNING.mob.xp * Math.max(0, level - def.level))) / 5) * 5;

/** Takes on the contracts that suit the level best and were not done recently. */
export function refillContracts(progress: ZoneProgress): ContractDef[] {
  const added: ContractDef[] = [];
  while (progress.contracts.length < ACTIVE_CONTRACTS) {
    const score = (c: ContractDef) => Math.abs(c.level - progress.level) + (c.level > progress.level + 1 ? 20 : 0)
      + 3 * (1 + progress.finished.lastIndexOf(c.id)) / Math.max(1, progress.finished.length);
    const next = CONTRACTS.filter((c) => !progress.contracts.some((a) => a.id === c.id)).sort((a, b) => score(a) - score(b))[0];
    if (!next) break;
    progress.contracts.push({ id: next.id, have: 0 });
    added.push(next);
  }
  return added;
}

/** Pilots used to collect weapons for the hardpoints of their ships. Whoever still has some gets credits for them. */
function sellWeapons(progress: ZoneProgress) {
  const old = progress as { weapons?: unknown; fresh?: unknown; loadouts?: unknown; shop?: unknown; finds?: unknown; remade?: unknown; taughtShop?: unknown; taughtHold?: unknown };
  const worth = Array.isArray(old.weapons) ? SPARE * old.weapons.length : 0;
  (['weapons', 'fresh', 'loadouts', 'shop', 'finds', 'remade', 'taughtShop', 'taughtHold'] as const).forEach((key) => delete old[key]);
  if (!worth) return;
  progress.credits += worth;
  progress.traded = (progress.traded ?? 0) + worth;
}

export function loadProgress(): ZoneProgress | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!saved || typeof saved.level !== 'number') return null;
    const { classId } = zoneShipFor(saved.classId);
    const progress: ZoneProgress = { ...newProgress(classId), ...saved, classId };
    progress.level = Math.min(ZONE_TUNING.maxLevel, Math.max(1, Math.round(progress.level)));
    progress.xp = Math.min(Math.max(0, progress.xp), xpToNext(progress.level));
    progress.contracts = progress.contracts.filter((c) => contractDef(c.id));
    refillContracts(progress);
    tidyModules(progress);
    sellWeapons(progress);
    return progress;
  } catch {
    return null; // no storage, or something else wrote there
  }
}

export function saveProgress(progress: ZoneProgress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Private windows have no storage: progress then lasts until the page is closed
  }
}

export function forgetProgress() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing was saved
  }
}
