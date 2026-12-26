/** What a player keeps between visits to the hunting zone. */
import { tidyArsenal } from './arsenal';
import { type FitIds, tidyModules } from './modules';
import { type Shop, tidyShop } from './shop';
import { AreaId, CONTRACTS, ContractDef, GearSlot, MobKind, xpToNext, ZONE_TUNING } from './zoneData';

export interface GearPiece {
  slot: GearSlot;
  rarity: number;
  /** Extra share, 0.06 is +6%. */
  bonus: number;
}

export interface ZoneProgress {
  classId: string;
  level: number;
  xp: number;
  credits: number;
  materials: Partial<Record<MobKind, number>>;
  gear: Partial<Record<GearSlot, GearPiece>>;
  /** Ids of the weapons that the pilot has besides the plain ones, those not looked at yet, and what each hull has on which hardpoint, see arsenal.ts. */
  weapons: string[];
  fresh: string[];
  loadouts: Record<string, Record<string, string>>;
  /** Engines and shields that the pilot has besides the standard ones, and which hull has which of them in its slots, see modules.ts. */
  modules: string[];
  fits: Record<string, FitIds>;
  /** Credits that came for old pieces of gear, until the pilot was told. */
  traded?: number;
  /** Had weapons with rarities, and was not told yet what became of them. */
  remade?: boolean;
  /** Knows about the engine and shield slots. */
  taughtSlots?: boolean;
  /** What the outpost sells, see shop.ts. Missing until the first look. */
  shop?: Shop;
  /** Knows that there is a shop. */
  taughtShop?: boolean;
  /** Weapons left behind by enemies so far. */
  finds: number;
  contracts: { id: string; have: number }[];
  /** Contracts finished, the most recent last. */
  finished: string[];
  kills: number;
  /** Kinds met and areas visited, for first-time hints. */
  met: MobKind[];
  /** Knows what a broken side is good for, see parts.ts. */
  taughtParts?: boolean;
  /** Knows where to find new weapons. */
  taughtHold?: boolean;
  visited: AreaId[];
}

const KEY = 'spacerpg.zone.v1';
const ACTIVE_CONTRACTS = 2;

export function newProgress(classId: string): ZoneProgress {
  const progress: ZoneProgress = {
    classId, level: 1, xp: 0, credits: 0, materials: {}, gear: {}, weapons: [], fresh: [], loadouts: {}, modules: [], fits: {}, finds: 0, contracts: [], finished: [], kills: 0, met: [], visited: [],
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

export function loadProgress(): ZoneProgress | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!saved || typeof saved.level !== 'number') return null;
    const progress: ZoneProgress = { ...newProgress(saved.classId), ...saved };
    progress.level = Math.min(ZONE_TUNING.maxLevel, Math.max(1, Math.round(progress.level)));
    progress.xp = Math.min(Math.max(0, progress.xp), xpToNext(progress.level));
    progress.contracts = progress.contracts.filter((c) => contractDef(c.id));
    refillContracts(progress);
    tidyModules(progress);
    tidyArsenal(progress);
    tidyShop(progress);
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
