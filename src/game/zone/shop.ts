/** The weapon shop at the outpost: six offers that change as the player hunts, all for the same price. */
import { has, take } from './arsenal';
import { PLAIN } from './makes';
import { ALL_WEAPONS, YARD_WEAPONS, type YardWeapon, yardWeapon } from './shipyard';
import type { ZoneProgress } from './zoneProgress';

export interface Shop {
  /** Ids of weapons that the player does not have. */
  stock: string[];
  /** New offers come once the player has this many kills. */
  until: number;
  /** An offer that waits for the player and stays when the others change. */
  kept?: string;
}

export const SHOP = {
  /** Kills between two deliveries. */
  every: 25,
  price: 200,
};

const shuffled = <X>(list: X[]): X[] => list.map((x) => ({ x, luck: Math.random() })).sort((a, b) => a.luck - b.luck).map(({ x }) => x);

/** Two light guns, two heavy ones and two torpedoes, of different kinds and makes as far as possible. A kept offer takes one of the places. */
function deliver(progress: ZoneProgress, kept?: YardWeapon): string[] {
  const makes = new Set(kept && [kept.make.id]);
  const isIn = [(w: YardWeapon) => w.size === 'light', (w: YardWeapon) => w.size === 'heavy' && !w.disables, (w: YardWeapon) => !!w.disables];
  return isIn.flatMap((isRight) => {
    const kinds = shuffled(YARD_WEAPONS.filter((w) => isRight(w) && w.kind !== kept?.kind)).map((w) => w.kind);
    return [...(kept && isRight(kept) ? [kept.id] : []), ...kinds.flatMap((kind) => {
      const news = shuffled(ALL_WEAPONS.filter((w) => w.kind === kind && w.make !== PLAIN && !has(progress, w)));
      const next = news.find((w) => !makes.has(w.make.id)) ?? news[0];
      if (next) makes.add(next.make.id);
      return next ? [next.id] : [];
    })].slice(0, 2);
  });
}

/** What is on sale. The first look fills the shelves. */
export function shopOf(progress: ZoneProgress): Shop {
  const { shop } = progress;
  if (!shop || progress.kills >= shop.until) {
    const wanted = shop?.stock.includes(shop.kept!) ? yardWeapon(shop.kept) : undefined;
    const kept = wanted && !has(progress, wanted) ? wanted : undefined;
    progress.shop = { stock: deliver(progress, kept), until: progress.kills + SHOP.every, kept: kept?.id };
  }
  return progress.shop!;
}
/** The offers, without those that the player found somewhere else meanwhile. */
export const offers = (progress: ZoneProgress): YardWeapon[] => shopOf(progress).stock.map((id) => yardWeapon(id)!).filter((w) => !has(progress, w));

/** Why the player cannot buy anything now, apart from being somewhere else. */
export const whyNot = ({ credits }: ZoneProgress): string | null => (credits < SHOP.price ? `You need ${SHOP.price - credits} more credits` : null);

export function buy(progress: ZoneProgress, id: string): boolean {
  const shop = shopOf(progress);
  const weapon = offers(progress).find((w) => w.id === id);
  if (!weapon || whyNot(progress)) return false;
  progress.credits -= SHOP.price;
  shop.stock = shop.stock.filter((other) => other !== id);
  if (shop.kept === id) delete shop.kept;
  return take(progress, weapon);
}

/** Drops a saved shop that does not make sense, such as one from when weapons had rarities. */
export function tidyShop(progress: ZoneProgress) {
  const { shop } = progress;
  if (shop && !(Array.isArray(shop.stock) && Number.isFinite(shop.until) && shop.stock.every((id) => typeof id === 'string' && yardWeapon(id)))) delete progress.shop;
}
