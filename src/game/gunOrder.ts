/** Which key fires which gun, and the colour that belongs to it: on its button, on its arc on the ground and in the shipyard, the same on every ship. */
import type { Weapon } from '../types';

export const isHeal = (w: Weapon): boolean => !!(w.isHealHull || w.isHealShield);
/** Fired with the gun keys: every gun, and torpedoes made for a bare hull. The others have keys of their own. */
export const isGun = (w: Weapon): boolean => (!w.isTorpedo || !!w.disables || !!w.against) && !isHeal(w);
/** A shield stops nearly all of it, so the key for all guns saves it for a side without one. */
export const forHulls = (w: Weapon): boolean => !!w.disables || (w.against?.shield ?? 1) < 0.5;

/** From the left side over the bow to the right side. Guns that point aft come last. */
const place = ({ mountAt, localFacingAngle = 0 }: Weapon) => (mountAt ? 0 : localFacingAngle > 3 ? -localFacingAngle : localFacingAngle);

/** The guns with their places in the list of weapons, in the order in which the keys 1, 2 and 3 fire them. */
export const gunsOf = (weapons: Weapon[]): { weapon: Weapon; index: number }[] =>
  weapons
    .map((weapon, index) => ({ weapon, index }))
    .filter(({ weapon }) => isGun(weapon))
    // The ships of Haven Reach have them in order already
    .sort((a, b) => place(b.weapon) - place(a.weapon));

/** Red and orange are left out: on the ground they mean danger. */
const COLORS = ['#3fb4ff', '#5be58c', '#ff86d0', '#ffe066', '#b684ff'];
export const gunColor = (key: number): string => COLORS[key % COLORS.length];
