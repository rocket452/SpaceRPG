/**
 * The weapons that a player has in Haven Reach. What a weapon can do and where it fits is in shipyard.ts and makes.ts.
 *
 * The plain ones belong to everybody. The other makes are found or bought once, and can then be mounted as often as the
 * player likes, on every hull. Each hull remembers what is on its hardpoints.
 */
import { PLAIN } from './makes';
import { ALL_WEAPONS, firstMounts, fitted, type Fitted, hullOf, makesFor, moved, shipWith, type YardWeapon, yardWeapon } from './shipyard';
import { MOBS, type MobKind, zoneShipFor, type ZoneShip } from './zoneData';
import type { ZoneProgress } from './zoneProgress';

/** Credits for one that the player has already, and for what older saves had to sell. */
export const SPARE = 40;

export const has = (progress: ZoneProgress, weapon: YardWeapon) => weapon.make === PLAIN || progress.weapons.includes(weapon.id);

/** Makes sure that the hull has a loadout: its first weapons, the first time that it flies. */
export function outfit(progress: ZoneProgress) {
  progress.loadouts[progress.classId] ??= { ...firstMounts(progress.classId) };
}

/** What is mounted on the ship that the player flies, in the order of the number keys. */
export const loadout = ({ classId, loadouts }: ZoneProgress): Fitted[] => fitted({ classId, mounts: loadouts[classId] ?? {} });
export const shipIn = (progress: ZoneProgress): ZoneShip => shipWith(progress.classId, zoneShipFor(progress.classId).title, loadout(progress));

/** Puts a weapon that the player has on a hardpoint, or takes one off when it goes `over` nothing. Returns whether anything changed. */
export function mountWeapon(progress: ZoneProgress, id: string, over: string | null, from?: string): boolean {
  const { classId, loadouts } = progress;
  const weapon = yardWeapon(id);
  if (!weapon || !has(progress, weapon)) return false;
  const before = JSON.stringify(loadouts[classId]);
  loadouts[classId] = moved(classId, loadouts[classId], id, over, from);
  return JSON.stringify(loadouts[classId]) !== before;
}

/** Gives the player a new weapon. False if there was nothing new about it. */
export function take(progress: ZoneProgress, weapon: YardWeapon): boolean {
  if (has(progress, weapon)) return false;
  progress.weapons.push(weapon.id);
  progress.fresh.push(weapon.id);
  return true;
}

/** Whether an enemy leaves this behind more often than others do. */
const isTypical = (mob: MobKind, { kind, make }: YardWeapon) => MOBS[mob].carries.includes(kind) && MOBS[mob].makes.includes(make.id);
/** The enemies to hunt for a weapon: those that have a liking for it, or else all that carry its kind. */
export function sourcesOf(weapon: YardWeapon): string[] {
  const kinds = Object.keys(MOBS) as MobKind[];
  const typical = kinds.filter((mob) => isTypical(mob, weapon));
  return (typical.length ? typical : kinds.filter((mob) => MOBS[mob].carries.includes(weapon.kind))).map((mob) => MOBS[mob].name);
}

/** How often an enemy leaves one of its own makes behind and not just any. */
const TYPICAL = 0.7;
const pick = <X>(list: X[]): X => list[Math.floor(Math.random() * list.length)];
/**
 * What an enemy leaves behind: a kind that it carries, mostly in one of its own makes. As long as there is something
 * that the player does not have yet, it is that.
 */
export function rollWeapon(progress: ZoneProgress, mob: MobKind): YardWeapon {
  const all = ALL_WEAPONS.filter((w) => w.make !== PLAIN && MOBS[mob].carries.includes(w.kind));
  const typical = all.filter((w) => isTypical(mob, w));
  const news = (list: YardWeapon[]) => list.filter((w) => !has(progress, w));
  const pools = Math.random() < TYPICAL ? [news(typical), news(all), typical] : [news(all), typical];
  return pick(pools.find((pool) => pool.length)!);
}

/** A weapon from when they had rarities, levels and traits. */
interface OldFind { id: string; kind: string; traits?: unknown; standard?: boolean }
const OLD_TRAITS: Record<string, [gun: string, torpedo: string]> = { wide: ['wide', 'wide'], quick: ['quick', 'quick'], far: ['long', 'long'], strong: ['focused', 'heavy'] };

/** Drops whatever does not belong into a save, and turns old finds into the makes that come closest: one for each trait. */
export function tidyArsenal(progress: ZoneProgress) {
  const plain = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
  const saved: unknown[] = Array.isArray(progress.weapons) ? progress.weapons : [];
  const old = saved.filter((w): w is OldFind => plain(w) && !!yardWeapon(w.kind));
  const became = new Map<string, string>();
  progress.weapons = [...new Set(saved.filter((id): id is string => typeof id === 'string' && !!yardWeapon(id) && yardWeapon(id)!.make !== PLAIN))];
  progress.fresh = (Array.isArray(progress.fresh) ? progress.fresh : []).filter((id) => progress.weapons.includes(id));
  old.forEach((find) => {
    const base = yardWeapon(find.kind)!;
    const makes = (Array.isArray(find.traits) ? find.traits : []).flatMap((t) => OLD_TRAITS[t]?.[base.disables ? 1 : 0] ?? []);
    const weapons = makes.map((make) => yardWeapon(`${base.kind}.${make}`)!).filter((w) => makesFor(base).includes(w.make));
    became.set(find.id, weapons[0]?.id ?? base.kind);
    const news = weapons.filter((w) => take(progress, w));
    if (!find.standard && !news.length) progress.credits += SPARE;
  });
  if (old.some((find) => !find.standard)) progress.remade = true;

  const loadouts = plain(progress.loadouts) ? progress.loadouts : {};
  progress.loadouts = {};
  Object.entries(loadouts).forEach(([classId, rack]) => {
    if (hullOf(classId).classId !== classId || !plain(rack)) return;
    const mounts = Object.fromEntries(Object.entries(rack).map(([mount, id]) => [mount, became.get(id) ?? id]));
    progress.loadouts[classId] = Object.fromEntries(fitted({ classId, mounts }).filter(({ weapon }) => has(progress, weapon)).map(({ mount, weapon }) => [mount.id, weapon.id]));
  });
}
