/**
 * Crippling hits. A side without a shield is a gap: the next shot through it knocks out one part of the enemy for a
 * while, the one that the player aims at. Each side gives one such hit, so for the next one the ship has to break
 * another side. A ship from the shipyard does it with torpedoes instead: every one that reaches the hull knocks out the
 * part that it is made for. The big announced attacks of the enemies do the same to a ship when they get through its shield.
 */
import type { ShieldArcKey, ShipEntity } from '../../types';
import { SIDES } from '../shieldRecharge';

export type Part = 'engines' | 'weapons' | 'shields';
export const PARTS: Part[] = ['engines', 'weapons', 'shields'];
export const PART_NAMES: Record<Part, string> = { engines: 'Engines', weapons: 'Weapons', shields: 'Shields' };

export const PART_TUNING = {
  /** Seconds that a part of an enemy stays down. */
  down: 12,
  /** All damage to an enemy is multiplied by this while its shields are knocked out. */
  bare: 1.35,
  /** Seconds between breaking a side and the first hit that counts. One salvo should not do both. */
  beat: 0.9,
  /** A ship of the players: how long, and what is left of each part meanwhile, in percent. */
  ours: { time: 6, engines: 55, weapons: 60, shields: 0 },
};

/** What the parts of an enemy are up to. */
export interface PartState {
  /** Seconds that each one is still down. */
  down: Record<Part, number>;
  /** When each side lost its shield, and whether its one crippling hit is used up. */
  broke: Partial<Record<ShieldArcKey, number>>;
  used: Partial<Record<ShieldArcKey, boolean>>;
  /** What the sides had left when the shields were knocked out. */
  kept: Record<ShieldArcKey, number>;
}

export const wholeParts = (): PartState => ({
  down: { engines: 0, weapons: 0, shields: 0 }, broke: {}, used: {}, kept: { front: 0, port: 0, back: 0, starboard: 0 },
});

export const isDown = (ship: ShipEntity, part: Part) => ship.mob!.parts.down[part] > 0;

/** The enemy is open anyway after its own mistake: more damage then, but nothing to knock out. */
const burntOut = ({ mob }: ShipEntity) => !mob!.def.siege && mob!.vent > 0;

/** Whether a shot through this side would knock out a part. Without a time a side counts that broke only just now. */
export function isGap(ship: ShipEntity, side: ShieldArcKey, time = Infinity): boolean {
  const { def, parts } = ship.mob!;
  if (!def.parts || parts.used[side] || ship.shields[side].current > 0 || burntOut(ship) || (isDown(ship, 'shields') && parts.kept[side] > 0)) return false;
  return time - (parts.broke[side] ?? -99) > PART_TUNING.beat;
}

/** The gap that is closest to a direction, seen from the bow. Null if there is none. */
export function nearestGap(ship: ShipEntity, from: number): ShieldArcKey | null {
  const off = (side: ShieldArcKey) => Math.abs(Math.atan2(Math.sin(from - POINTS[side]), Math.cos(from - POINTS[side])));
  return SIDES.filter((side) => isGap(ship, side)).sort((a, b) => off(a) - off(b))[0] ?? null;
}

/** Where a side points, seen from the bow. +X is on the left. */
export const POINTS: Record<ShieldArcKey, number> = { front: 0, port: Math.PI / 2, back: Math.PI, starboard: -Math.PI / 2 };

/** Knocks a part out. What that means for an enemy is up to its own rules, only the shields are the same for all. `used` is the side that gave its one hit for it. */
export function knockOut(ship: ShipEntity, part: Part, used?: ShieldArcKey) {
  const { parts } = ship.mob!;
  if (used) parts.used[used] = true;
  if (part === 'shields' && !isDown(ship, 'shields')) {
    SIDES.forEach((s) => {
      parts.kept[s] = ship.shields[s].current;
      ship.shields[s].current = 0;
    });
  }
  parts.down[part] = PART_TUNING.down;
}

/** Counts down. The shields come back as they were. */
export function runParts(ship: ShipEntity, dt: number) {
  const mob = ship.mob!;
  const { parts } = mob;
  (Object.keys(parts.down) as Part[]).forEach((part) => {
    if (parts.down[part] <= 0) return;
    parts.down[part] = Math.max(0, parts.down[part] - dt);
    if (parts.down[part] > 0 || part !== 'shields') return;
    SIDES.forEach((side, i) => {
      // While it is burnt out they stay away, and come back together with the rest
      if (burntOut(ship)) mob.kept[i] = Math.max(mob.kept[i], parts.kept[side]);
      else ship.shields[side].current = Math.max(ship.shields[side].current, parts.kept[side]);
      parts.kept[side] = 0;
    });
  });
}
