/** The weapon shop at the outpost: six offers that change as the player hunts, one of them always rare. */
import { type Found, forge, HOLD, priceOf } from './arsenal';
import { YARD_WEAPONS, yardWeapon } from './shipyard';
import type { ZoneProgress } from './zoneProgress';

export interface Shop {
  stock: Found[];
  /** New offers come once the player has this many kills. */
  until: number;
  /** An offer that waits for the player and stays when the others change. */
  kept?: string;
}

export const SHOP = {
  /** Kills between two deliveries. */
  every: 25,
  /** Common, fine and rare weapons cost this many times what they sell for. */
  cost: [5, 9, 15],
  rarities: [0, 0, 1, 1, 1, 2],
};

export const costOf = (item: Found) => Math.round((priceOf(item) * SHOP.cost[item.rarity]) / 5) * 5;

const shuffled = <X>(list: X[]): X[] => list.map((x) => ({ x, luck: Math.random() })).sort((a, b) => a.luck - b.luck).map(({ x }) => x);

/** Two light guns, two heavy ones and two torpedoes, all different. A kept offer takes one of the places. */
function deliver(progress: ZoneProgress, kept?: Found): Found[] {
  const kinds = [
    YARD_WEAPONS.filter((w) => w.size === 'light'),
    YARD_WEAPONS.filter((w) => w.size === 'heavy' && !w.disables),
    YARD_WEAPONS.filter((w) => w.disables),
  ].flatMap((group) => {
    const mine = group.filter((w) => w.id === kept?.kind);
    return [...mine, ...shuffled(group.filter((w) => !mine.includes(w)))].slice(0, 2).filter((w) => !mine.includes(w));
  });
  const rarities = shuffled(SHOP.rarities.filter((r, i, all) => !kept || i !== all.indexOf(kept.rarity)));
  return [...(kept ? [kept] : []), ...kinds.map((w, i) => forge(w.id, progress.level, rarities[i]))].sort((a, b) => costOf(a) - costOf(b));
}

/** What is on sale. The first look fills the shelves. */
export function shopOf(progress: ZoneProgress): Shop {
  if (!progress.shop || progress.kills >= progress.shop.until) {
    const kept = progress.shop?.stock.find((w) => w.id === progress.shop!.kept);
    progress.shop = { stock: deliver(progress, kept), until: progress.kills + SHOP.every, kept: kept?.id };
  }
  return progress.shop;
}

/** Why the player cannot buy this now, apart from being somewhere else. */
export function whyNot(progress: ZoneProgress, item: Found): string | null {
  const missing = costOf(item) - progress.credits;
  if (missing > 0) return `You need ${missing} more credits`;
  return progress.weapons.length >= HOLD ? 'Your hold is full, sell something first' : null;
}

export function buy(progress: ZoneProgress, id: string): Found | null {
  const shop = shopOf(progress);
  const item = shop.stock.find((w) => w.id === id);
  if (!item || whyNot(progress, item)) return null;
  progress.credits -= costOf(item);
  shop.stock = shop.stock.filter((w) => w !== item);
  if (shop.kept === id) delete shop.kept;
  item.fresh = true;
  progress.weapons.push(item);
  return item;
}

/** Drops whatever does not belong into a saved shop. */
export function tidyShop(progress: ZoneProgress) {
  const { shop } = progress;
  if (!shop) return;
  const ok = Array.isArray(shop.stock) && Number.isFinite(shop.until) && shop.stock.every((w) => w && typeof w.id === 'string' && yardWeapon(w.kind) && SHOP.cost[w.rarity] && Number.isFinite(w.bonus) && Array.isArray(w.traits));
  if (!ok) delete progress.shop;
}
