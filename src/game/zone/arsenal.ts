/**
 * Weapons that a player finds, keeps and mounts. What a weapon can do and where it fits is in shipyard.ts.
 *
 * All weapons are in one hold, and every hull has its own loadout of them: a weapon can be on several hulls, because
 * only one of them flies at a time. Each hull comes with standard weapons that cannot be sold, so no ship is ever unarmed.
 */
import { firstMounts, fits, type Fitted, type Hardpoint, hullOf, shipWith, type YardWeapon, yardWeapon } from './shipyard';
import { MOBS, type MobKind, RARITY, zoneShipFor, type ZoneShip } from './zoneData';
import type { ZoneProgress } from './zoneProgress';

export type Trait = 'wide' | 'quick' | 'far' | 'strong';
/** What makes a good find special. The numbers are factors. */
export const TRAITS: Record<Trait, { text: string; arc?: number; cooldown?: number; reach?: number; damage?: number }> = {
  wide: { text: '+25% arc', arc: 1.25 },
  quick: { text: '12% faster', cooldown: 0.88 },
  far: { text: '+12% range', reach: 1.12 },
  strong: { text: '+10% damage', damage: 1.1 },
};

export interface Found {
  id: string;
  /** One of YARD_WEAPONS. */
  kind: string;
  /** Place in RARITY, and the number of its traits. */
  rarity: number;
  /** Extra damage as a share, 0.06 is +6%. Grows with the level of the enemy that carried it. */
  bonus: number;
  traits: Trait[];
  /** Came with a hull. */
  standard?: boolean;
  /** Not looked at yet. */
  fresh?: boolean;
}

/** More than this does not fit into the hold. */
export const HOLD = 40;

let serial = 0;
const newId = () => `w${Date.now().toString(36)}${(++serial).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** The weapon with everything that this piece adds. */
export function weaponOf({ kind, bonus, traits }: Found): YardWeapon {
  const base = yardWeapon(kind)!;
  const times = (what: 'arc' | 'cooldown' | 'reach' | 'damage') => traits.reduce((all, t) => all * (TRAITS[t][what] ?? 1), 1);
  return {
    ...base,
    damage: base.damage * (1 + bonus) * times('damage'),
    cooldown: Math.round(base.cooldown * times('cooldown') * 10) / 10,
    arc: Math.round(base.arc * times('arc')),
    reach: times('reach'),
  };
}
export const foundName = ({ kind, rarity, standard }: Found) => `${standard ? 'Standard' : RARITY[rarity].name} ${yardWeapon(kind)!.name.toLowerCase()}`;

/** Makes sure that the hull has a loadout: its standard weapons, the first time that it flies. */
export function outfit(progress: ZoneProgress) {
  const { classId, loadouts, weapons } = progress;
  if (loadouts[classId]) return;
  loadouts[classId] = Object.fromEntries(Object.entries(firstMounts(classId)).map(([mount, kind]) => {
    const item: Found = { id: newId(), kind, rarity: 0, bonus: 0, traits: [], standard: true };
    weapons.push(item);
    return [mount, item.id];
  }));
}

/** What is mounted on the ship that the player flies, in the order of the number keys. */
export function loadout(progress: ZoneProgress): (Fitted & { item: Found })[] {
  const rack = progress.loadouts[progress.classId] ?? {};
  return hullOf(progress.classId).mounts.flatMap((mount) => {
    const item = progress.weapons.find((w) => w.id === rack[mount.id]);
    return item ? [{ mount, weapon: weaponOf(item), item }] : [];
  });
}
export const shipIn = (progress: ZoneProgress): ZoneShip => shipWith(progress.classId, zoneShipFor(progress.classId).title, loadout(progress));

/** What is not on this ship, the newest and the best first. */
export function inHold(progress: ZoneProgress): Found[] {
  const mounted = new Set(Object.values(progress.loadouts[progress.classId] ?? {}));
  return progress.weapons.filter((w) => !mounted.has(w.id))
    .sort((a, b) => Number(!!b.fresh) - Number(!!a.fresh) || Number(!!a.standard) - Number(!!b.standard) || b.rarity - a.rarity || b.bonus - a.bonus);
}

const mountOf = (progress: ZoneProgress, id: string): Hardpoint => hullOf(progress.classId).mounts.find((m) => m.id === id)!;
export const fitsOn = (mount: Hardpoint, item: Found) => fits(mount, yardWeapon(item.kind)!);

/** Puts a weapon on a hardpoint. What was there goes to where this one came from, or into the hold. */
export function mountFound(progress: ZoneProgress, mountId: string, itemId: string): boolean {
  const rack = progress.loadouts[progress.classId];
  const item = progress.weapons.find((w) => w.id === itemId);
  if (!item || !fitsOn(mountOf(progress, mountId), item)) return false;
  const from = Object.keys(rack).find((m) => rack[m] === itemId);
  if (from === mountId) return false;
  const other = progress.weapons.find((w) => w.id === rack[mountId]);
  if (from) delete rack[from];
  rack[mountId] = itemId;
  if (from && other && fitsOn(mountOf(progress, from), other)) rack[from] = other.id;
  return true;
}
export function takeOff(progress: ZoneProgress, mountId: string) {
  delete progress.loadouts[progress.classId][mountId];
}

/** The hulls that carry it. */
export const carriers = ({ loadouts }: ZoneProgress, id: string): string[] =>
  Object.keys(loadouts).filter((classId) => Object.values(loadouts[classId]).includes(id)).map((classId) => zoneShipFor(classId).title);
export const priceOf = ({ rarity, bonus }: Found) => Math.round(8 * RARITY[rarity].factor + bonus * 200);
export const canSell = (progress: ZoneProgress, item: Found) => !item.standard && !carriers(progress, item.id).length;

/** Sells what can be sold of these, and returns the credits. */
export function sell(progress: ZoneProgress, items: Found[]): number {
  const gone = new Set(items.filter((item) => canSell(progress, item)));
  const credits = [...gone].reduce((sum, item) => sum + priceOf(item), 0);
  progress.weapons = progress.weapons.filter((w) => !gone.has(w));
  progress.credits += credits;
  return credits;
}

/** Who carries a kind of weapon. */
export const sourcesOf = (kind: string): string[] => Object.values(MOBS).filter((m) => m.carries.includes(kind)).map((m) => m.name);

const pick = <X>(list: X[]): X => list[Math.floor(Math.random() * list.length)];
/** A new piece. The bonus grows with the level and the rarity, and every step of rarity adds a trait. */
export function forge(kind: string, level: number, rarity: number): Found {
  const traits = (Object.keys(TRAITS) as Trait[]).map((trait) => ({ trait, luck: Math.random() })).sort((a, b) => a.luck - b.luck);
  const bonus = (2 + 0.9 * level) * RARITY[rarity].factor * (0.9 + Math.random() * 0.2);
  return { id: newId(), kind, rarity, bonus: Math.round(bonus) / 100, traits: traits.slice(0, rarity).map((t) => t.trait) };
}
/** What an enemy of this level leaves behind. `least` is the lowest rarity. */
export function rollFound(mob: MobKind, level: number, least = 0): Found {
  const weights = RARITY.map((r, i) => (i < least ? 0 : r.weight));
  let left = Math.random() * weights.reduce((sum, w) => sum + w, 0);
  const rarity = Math.max(least, weights.findIndex((w) => (left -= w) < 0));
  return { ...forge(pick(MOBS[mob].carries), level, rarity), fresh: true };
}

/** Drops whatever does not belong into a saved hold, such as weapons that no longer exist. */
export function tidyArsenal(progress: ZoneProgress) {
  const { weapons, loadouts } = progress;
  progress.weapons = (Array.isArray(weapons) ? weapons : []).filter((w) => w && typeof w.id === 'string' && yardWeapon(w.kind) && RARITY[w.rarity] && Number.isFinite(w.bonus))
    .map((w) => ({ ...w, traits: (Array.isArray(w.traits) ? w.traits : []).filter((t) => t in TRAITS) }));
  progress.loadouts = {};
  Object.entries(loadouts && typeof loadouts === 'object' ? loadouts : {}).forEach(([classId, rack]) => {
    if (hullOf(classId).classId !== classId || !rack) return;
    progress.loadouts[classId] = Object.fromEntries(hullOf(classId).mounts.flatMap((mount) => {
      const item = progress.weapons.find((w) => w.id === rack[mount.id]);
      return item && fitsOn(mount, item) ? [[mount.id, item.id]] : [];
    }));
  });
}
