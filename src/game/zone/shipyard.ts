/**
 * The shipyard: hulls with hardpoints, the weapons that fit on them, and the ships that the player built.
 *
 * Guns break the shield of a side, torpedoes do the work behind it: a shield stops nearly all of a torpedo, but on the
 * bare hull it hits hard and knocks out the part that it is made for. Guns knock nothing out themselves, otherwise
 * nobody would need torpedoes. Every weapon comes in several makes, see makes.ts. In Haven Reach they are found and
 * bought first, see arsenal.ts.
 */
import type { Weapon, WeaponType } from '../../types';
import { type Make, MAKES, PLAIN } from './makes';
import type { Part } from './parts';
import { zoneShipFor, type ZoneShip } from './zoneData';

export type Size = 'light' | 'heavy';

export interface Hardpoint {
  id: string;
  name: string;
  /** For the names of guns: "Left battery". */
  short: string;
  size: Size;
  /** Middle of its arc, seen from the bow. +X is on the left, like everywhere. */
  facing: number;
  /** Turns all the way round, but guns do less damage there. */
  turret?: boolean;
  /** Where it sits on the model. */
  at: [number, number, number];
}

export interface Hull {
  classId: string;
  about: string;
  mounts: Hardpoint[];
}

const LEFT = Math.PI / 2;

/** In the order of the number keys: from left to right, the stern last. */
export const HULLS: Hull[] = [
  {
    classId: 'vanguard_brawler',
    about: 'Slow and tough, with the most hardpoints. Its sides can carry heavy guns.',
    mounts: [
      { id: 'left', name: 'Left side', short: 'Left', size: 'heavy', facing: LEFT, at: [3.3, 0.34, -0.7] },
      { id: 'bow', name: 'Bow', short: 'Bow', size: 'heavy', facing: 0, at: [0, 0.52, 3.7] },
      { id: 'turret', name: 'Turret', short: 'Turret', size: 'light', facing: 0, turret: true, at: [0, 1, 0.7] },
      { id: 'right', name: 'Right side', short: 'Right', size: 'heavy', facing: -LEFT, at: [-3.3, 0.34, -0.7] },
      { id: 'stern', name: 'Stern', short: 'Rear', size: 'light', facing: Math.PI, at: [0, 0.52, -3.2] },
    ],
  },
  {
    classId: 'vector_dragoon',
    about: 'Fast and fragile, for attacks in passes. The plasma on E is built in.',
    mounts: [
      { id: 'bow', name: 'Bow', short: 'Bow', size: 'heavy', facing: 0, at: [0, 0.4, 2.2] },
      { id: 'turret', name: 'Turret', short: 'Turret', size: 'light', facing: 0, turret: true, at: [0, 0.55, 0.3] },
      { id: 'stern', name: 'Stern', short: 'Rear', size: 'light', facing: Math.PI, at: [0, 0.34, -1.1] },
    ],
  },
  {
    classId: 'sanctuary_support',
    about: 'Repairs itself with E. The damage of beams on this hull refills its shields.',
    mounts: [
      { id: 'left', name: 'Left side', short: 'Left', size: 'light', facing: LEFT, at: [2, 0.36, 0.2] },
      { id: 'bow', name: 'Bow', short: 'Bow', size: 'heavy', facing: 0, at: [0, 0.36, 3.1] },
      { id: 'right', name: 'Right side', short: 'Right', size: 'light', facing: -LEFT, at: [-2, 0.36, 0.2] },
      { id: 'stern', name: 'Turret', short: 'Turret', size: 'light', facing: 0, turret: true, at: [0, 0.36, -2.9] },
    ],
  },
];

export interface YardWeapon {
  /** Its kind for a plain one, otherwise with its make: "battery.steady". */
  id: string;
  kind: string;
  make: Make;
  name: string;
  /** For the buttons in a fight, after the name of the hardpoint. */
  short: string;
  /** A light weapon also fits on a heavy hardpoint, but not the other way round. */
  size: Size;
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
  /** Factor for its range. */
  reach?: number;
  /** A torpedo, and the part that it knocks out. */
  disables?: Part;
}

export const TURRET = { damage: 0.8 };
/** How a torpedo flies: metres per second, degrees per second, seconds. It outranges the guns a little. */
const TORPEDO = { damage: 150, cooldown: 11, arc: 70, reach: 1.15, guided: { speed: 26, turn: 60, life: 3.4 } };

/** The plain ones, one of each kind. */
export const YARD_WEAPONS: YardWeapon[] = ([
  { id: 'beam', name: 'Beam', short: 'beam', size: 'light', type: 'phaser_beam', color: '#38bdf8', damage: 38, cooldown: 3.8, arc: 100, thickness: 1.4, about: 'Wide arc, never misses.' },
  { id: 'pulse', name: 'Pulse gun', short: 'pulse', size: 'light', type: 'heavy_cannon', color: '#f97316', damage: 47, cooldown: 3.8, arc: 70, pulses: 3, about: 'More damage, narrower arc.' },
  { id: 'breaker', name: 'Shield breaker', short: 'breaker', size: 'light', type: 'breaker_beam', color: '#10b981', damage: 42, cooldown: 3.8, arc: 90, thickness: 1.6, about: 'Strips shields, weak against a hull.' },
  { id: 'battery', name: 'Battery', short: 'battery', size: 'heavy', type: 'heavy_cannon', color: '#a855f7', damage: 70, cooldown: 4.5, arc: 90, pulses: 5, about: 'The all-round heavy gun.' },
  { id: 'lance', name: 'Siege lance', short: 'lance', size: 'heavy', type: 'phaser_beam', color: '#ef4444', damage: 126, cooldown: 8, arc: 40, thickness: 3, about: 'One huge hit in a narrow arc. Make it count.' },
  { id: 'stall', name: 'Stall torpedo', short: 'stall', size: 'heavy', type: 'stall_torpedo', color: '#eab308', damage: TORPEDO.damage, cooldown: TORPEDO.cooldown, arc: TORPEDO.arc, disables: 'engines', about: 'Knocks out the engines.' },
  { id: 'jam', name: 'Jam torpedo', short: 'jam', size: 'heavy', type: 'jam_torpedo', color: '#ec4899', damage: TORPEDO.damage, cooldown: TORPEDO.cooldown, arc: TORPEDO.arc, disables: 'weapons', about: 'Knocks out the weapons.' },
  { id: 'drain', name: 'Drain torpedo', short: 'drain', size: 'heavy', type: 'drain_torpedo', color: '#38bdf8', damage: TORPEDO.damage, cooldown: TORPEDO.cooldown, arc: TORPEDO.arc, disables: 'shields', about: 'Knocks out all four shield sides.' },
] as Omit<YardWeapon, 'kind' | 'make'>[]).map((w) => ({ ...w, kind: w.id, make: PLAIN }));

/** The makes that a kind of weapon comes in, the plain one first. */
export const makesFor = ({ disables }: YardWeapon) => MAKES.filter(({ only }) => !only || (only === 'torpedoes') === !!disables);

/** Every weapon there is, in all its makes. */
export const ALL_WEAPONS: YardWeapon[] = YARD_WEAPONS.flatMap((plain) => makesFor(plain).map((make) => (make === PLAIN ? plain : {
  ...plain, make, id: `${plain.kind}.${make.id}`, name: `${make.name} ${plain.name.toLowerCase()}`, reach: make.reach,
  damage: plain.damage * (make.damage ?? 1), cooldown: Math.round(plain.cooldown * (make.cooldown ?? 1) * 10) / 10, arc: Math.round(plain.arc * (make.arc ?? 1)),
})));
const byId = new Map(ALL_WEAPONS.map((w) => [w.id, w]));

/** What a weapon does to a shield and to a hull, for those that treat them differently. By type, because a hit only knows that. */
export const AGAINST: Partial<Record<string, { shield: number; hull: number }>> = {
  breaker_beam: { shield: 1.75, hull: 0.55 },
  stall_torpedo: { shield: 0.1, hull: 1 },
  jam_torpedo: { shield: 0.1, hull: 1 },
  drain_torpedo: { shield: 0.1, hull: 1 },
};
/** The part that a hit of this type knocks out. */
export const DISABLES: Partial<Record<string, Part>> = Object.fromEntries(YARD_WEAPONS.flatMap((w) => (w.disables ? [[w.type, w.disables]] : [])));

/** A ship that the player built: what is on each hardpoint. */
export interface Build {
  id: string;
  name: string;
  classId: string;
  mounts: Record<string, string>;
}

export const hullOf = (classId: string): Hull => HULLS.find((h) => h.classId === classId) ?? HULLS[0];
export const yardWeapon = (id: string | undefined) => byId.get(id ?? '');
export const fits = (mount: Hardpoint, weapon: YardWeapon) => mount.size === 'heavy' || weapon.size === 'light';
export const arcOn = (mount: Hardpoint, weapon: YardWeapon) => Math.min(360, mount.turret ? 360 * (weapon.make.arc ?? 1) : weapon.arc);
export const damageOn = (mount: Hardpoint, weapon: YardWeapon) => Math.round(weapon.damage * (mount.turret ? TURRET.damage : 1));

/** Damage of a shot. Two numbers for a make whose damage depends on how the ship is flown: without the bonus and with it. */
export const shotsOn = (mount: Hardpoint, weapon: YardWeapon): number[] => {
  const { bonus } = weapon.make;
  return (bonus ? [bonus.less, bonus.more] : [1]).map((factor) => Math.round(damageOn(mount, weapon) * factor));
};

/** A weapon on its hardpoint. */
export interface Fitted {
  mount: Hardpoint;
  weapon: YardWeapon;
}

/** What is mounted, in the order of the number keys. */
export const fitted = (build: Pick<Build, 'classId' | 'mounts'>): Fitted[] =>
  hullOf(build.classId).mounts.flatMap((mount) => {
    const weapon = yardWeapon(build.mounts[mount.id]);
    return weapon && fits(mount, weapon) ? [{ mount, weapon }] : [];
  });

/** What is mounted after a weapon was put on a hardpoint, or dropped `over` nothing. One that comes `from` another hardpoint changes places with what was there. */
export function moved(classId: string, mounts: Build['mounts'], id: string, over: string | null, from?: string): Build['mounts'] {
  const place = (mountId?: string | null) => hullOf(classId).mounts.find((m) => m.id === mountId);
  const suits = (weaponId: string | undefined, mountId?: string | null) => !!place(mountId) && !!yardWeapon(weaponId) && fits(place(mountId)!, yardWeapon(weaponId)!);
  const after = { ...mounts };
  if (from) delete after[from];
  if (!over) return after;
  if (!suits(id, over)) return mounts;
  if (from && suits(mounts[over], from)) after[from] = mounts[over];
  return { ...after, [over]: id };
}

export function toWeapon(mount: Hardpoint, weapon: YardWeapon, ranges: number): Weapon {
  const { disables, type, color, cooldown, pulses, thickness, kind, make } = weapon;
  const arc = arcOn(mount, weapon);
  const { speed, turn, life } = TORPEDO.guided;
  const flight = make.flight ?? { speed: 1, turn: 1 };
  return {
    id: `${mount.id}_${weapon.id}`, name: disables && !mount.facing ? yardWeapon(kind)!.name : `${mount.short} ${weapon.short}`, type, color, cooldown, thickness,
    firingArc: arc >= 360 ? 'broadside_360' : `mount_${mount.id}`,
    arcAngleDegrees: arc, localFacingAngle: mount.facing, mountAt: mount.at, model: kind, ...(make !== PLAIN && { make: make.id }),
    baseDamage: damageOn(mount, weapon), currentCooldown: 0, energyCost: 0, range: Math.round(ranges * (disables ? TORPEDO.reach : 1) * (weapon.reach ?? 1)),
    isTorpedo: !!disables, isPulse: !!pulses, pulseCount: pulses, soundName: disables ? 'torpedo' : 'phaser',
    ...(disables && { disables, guided: { speed: speed * flight.speed, turn: turn * flight.turn, life: (life * (weapon.reach ?? 1)) / flight.speed } }),
  };
}

/** The hull with these weapons, as a ship that the rules of Haven Reach can fly. */
export function shipWith(classId: string, title: string, weapons: Fitted[]): ZoneShip {
  const base = zoneShipFor(classId);
  return { ...base, title, fitted: weapons.map(({ mount, weapon }) => toWeapon(mount, weapon, base.ranges)) };
}
export const shipOf = (build: Build): ZoneShip => shipWith(build.classId, build.name, fitted(build));

const off = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** Damage per second of all guns that reach straight ahead, left, right and back, without bonuses. Torpedoes do not count. */
export function firepower(weapons: Fitted[]): { front: number; left: number; right: number; back: number } {
  const towards = (way: number) => weapons
    .filter(({ mount, weapon }) => !weapon.disables && off(mount.facing, way) <= (arcOn(mount, weapon) * Math.PI) / 360)
    .reduce((sum, { mount, weapon }) => sum + shotsOn(mount, weapon)[0] / weapon.cooldown, 0);
  return { front: towards(0), left: towards(LEFT), right: towards(-LEFT), back: towards(Math.PI) };
}

// ---------------------------------------------------------------- The player's ships

export const MOST_BUILDS = 6;
const KEY = 'spacerpg.shipyard.v1';

/** One finished ship of each hull to start from. */
const FIRST: Build[] = [
  { id: 'first_meridian', name: 'Hammer', classId: 'vanguard_brawler', mounts: { left: 'battery', bow: 'stall', turret: 'beam', right: 'battery', stern: 'beam' } },
  { id: 'first_wisp', name: 'Needle', classId: 'vector_dragoon', mounts: { bow: 'jam', turret: 'beam', stern: 'pulse' } },
  { id: 'first_solace', name: 'Lantern', classId: 'sanctuary_support', mounts: { left: 'beam', bow: 'drain', right: 'beam', stern: 'beam' } },
];

export const firstMounts = (classId: string): Build['mounts'] => (FIRST.find((b) => b.classId === classId) ?? FIRST[0]).mounts;

/** A new ship of a hull comes with the weapons of the first one, so that it can fly at once. */
export function newBuild(classId: string, others: Build[]): Build {
  const mounts = firstMounts(classId);
  let nr = 2;
  const name = (n: number) => `${zoneShipFor(classId).title} ${n}`;
  while (others.some((b) => b.name === name(nr))) nr++;
  return { id: `build_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e6).toString(36)}`, name: name(nr), classId, mounts: { ...mounts } };
}

/** Drops whatever does not belong there, such as weapons that no longer exist. */
function tidy(saved: Partial<Build>): Build[] {
  if (!saved || typeof saved.id !== 'string' || !HULLS.some((h) => h.classId === saved.classId)) return [];
  const mounts: Build['mounts'] = {};
  hullOf(saved.classId!).mounts.forEach((mount) => {
    const weapon = yardWeapon(saved.mounts?.[mount.id]);
    if (weapon && fits(mount, weapon)) mounts[mount.id] = weapon.id;
  });
  return [{ id: saved.id, name: String(saved.name ?? '').slice(0, 18) || 'No name', classId: saved.classId!, mounts }];
}

export function loadBuilds(): Build[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    const builds = Array.isArray(saved) ? saved.flatMap(tidy).slice(0, MOST_BUILDS) : [];
    if (builds.length) return builds;
  } catch {
    // no storage, or something else wrote there
  }
  return FIRST.map((b) => ({ ...b, mounts: { ...b.mounts } }));
}

export function saveBuilds(builds: Build[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(builds));
  } catch {
    // Private windows have no storage: the ships then last until the page is closed
  }
}
