/**
 * The ships of Haven Reach: which guns each one has, where they sit and which way they shoot. All of it belongs to the
 * design of a ship and never changes. What a pilot chooses are the parts in the four slots, see modules.ts.
 *
 * Guns break the shield of a side, and the torpedo does the work behind it: a shield stops nearly all of it, but on the
 * bare hull it hits hard and knocks out the part that it is made for. Every ship has another torpedo.
 */
import type { Weapon, WeaponType } from '../../types';
import type { Part } from './parts';
import { zoneShipFor, type ZoneShip } from './zoneData';

export type GunKind = 'beam' | 'pulse' | 'battery' | 'stall' | 'jam' | 'drain';

interface GunDef {
  type: WeaponType;
  color: string;
  about: string;
  /** Per shot or salvo. */
  damage: number;
  cooldown: number;
  /** Degrees. */
  arc: number;
  pulses?: number;
  thickness?: number;
  /** A torpedo, and the part that it knocks out. */
  disables?: Part;
}

/** How a torpedo flies: metres per second, degrees per second, seconds. It outranges the guns a little. */
const TORPEDO = { reach: 1.15, guided: { speed: 26, turn: 60, life: 3.4 } };
const torpedo = (type: WeaponType, disables: Part, color: string, about: string): GunDef => ({ type, disables, color, about, damage: 150, cooldown: 11, arc: 70 });

export const GUNS: Record<GunKind, GunDef> = {
  beam: { type: 'phaser_beam', color: '#38bdf8', damage: 38, cooldown: 3.8, arc: 100, thickness: 1.4, about: 'Wide arc, never misses' },
  pulse: { type: 'heavy_cannon', color: '#f97316', damage: 47, cooldown: 3.8, arc: 70, pulses: 3, about: 'Hits hard, narrow arc' },
  battery: { type: 'heavy_cannon', color: '#a855f7', damage: 70, cooldown: 4.5, arc: 90, pulses: 5, about: 'The big guns of the ship' },
  stall: torpedo('stall_torpedo', 'engines', '#eab308', 'Knocks out the engines through an open side'),
  jam: torpedo('jam_torpedo', 'weapons', '#ec4899', 'Knocks out the weapons through an open side'),
  drain: torpedo('drain_torpedo', 'shields', '#38bdf8', 'Knocks out all shields through an open side'),
};

export interface Mount {
  id: string;
  name: string;
  gun: GunKind;
  /** Middle of its arc, seen from the bow. +X is on the left, like everywhere. */
  facing: number;
  /** Shoots all the way round, but does less damage. */
  turret?: boolean;
  /** Where it sits on the model. */
  at: [number, number, number];
}

const LEFT = Math.PI / 2;
const TURRET = 0.8;

/** In the order of the number keys: from left to right, the stern last. */
export const HULLS: Record<string, Mount[]> = {
  vanguard_brawler: [
    { id: 'left', name: 'Left battery', gun: 'battery', facing: LEFT, at: [3.3, 0.34, -0.7] },
    { id: 'bow', name: 'Stall torpedo', gun: 'stall', facing: 0, at: [0, 0.52, 3.7] },
    { id: 'turret', name: 'Turret beam', gun: 'beam', facing: 0, turret: true, at: [0, 1, 0.7] },
    { id: 'right', name: 'Right battery', gun: 'battery', facing: -LEFT, at: [-3.3, 0.34, -0.7] },
    { id: 'stern', name: 'Rear beam', gun: 'beam', facing: Math.PI, at: [0, 0.52, -3.2] },
  ],
  vector_dragoon: [
    { id: 'bow', name: 'Jam torpedo', gun: 'jam', facing: 0, at: [0, 0.4, 2.2] },
    { id: 'turret', name: 'Turret beam', gun: 'beam', facing: 0, turret: true, at: [0, 0.55, 0.3] },
    { id: 'stern', name: 'Rear pulse', gun: 'pulse', facing: Math.PI, at: [0, 0.34, -1.1] },
  ],
  sanctuary_support: [
    { id: 'left', name: 'Left beam', gun: 'beam', facing: LEFT, at: [2, 0.36, 0.2] },
    { id: 'bow', name: 'Drain torpedo', gun: 'drain', facing: 0, at: [0, 0.36, 3.1] },
    { id: 'right', name: 'Right beam', gun: 'beam', facing: -LEFT, at: [-2, 0.36, 0.2] },
    { id: 'stern', name: 'Turret beam', gun: 'beam', facing: 0, turret: true, at: [0, 0.36, -2.9] },
  ],
};

/** What a torpedo does to a shield, and the part that it knocks out. By type, because a hit only knows that. */
export const THROUGH_SHIELD = 0.1;
export const DISABLES: Partial<Record<string, Part>> = Object.fromEntries(Object.values(GUNS).flatMap((g) => (g.disables ? [[g.type, g.disables]] : [])));

export function gunOf({ id, name, gun, facing, turret, at }: Mount, ranges: number): Weapon {
  const { type, color, damage, cooldown, arc, pulses, thickness, disables } = GUNS[gun];
  return {
    id: `${id}_${gun}`, name, type, color, cooldown, thickness,
    firingArc: turret ? 'broadside_360' : `mount_${id}`, arcAngleDegrees: turret ? 360 : arc, localFacingAngle: facing, mountAt: at, model: gun,
    baseDamage: Math.round(damage * (turret ? TURRET : 1)), currentCooldown: 0, energyCost: 0, range: Math.round(ranges * (disables ? TORPEDO.reach : 1)),
    isTorpedo: !!disables, isPulse: !!pulses, pulseCount: pulses, soundName: disables ? 'torpedo' : 'phaser',
    ...(disables && { disables, guided: TORPEDO.guided }),
  };
}

/** A ship as the player flies it in Haven Reach, with its own guns. The other captains, the raids and the war have other ones. */
export function playerShip(classId: string): ZoneShip {
  const ship = zoneShipFor(classId);
  return { ...ship, guns: HULLS[ship.classId].map((mount) => gunOf(mount, ship.ranges)) };
}
