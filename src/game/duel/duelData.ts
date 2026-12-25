/** Ships, weapons and captains of the duel. Run scripts/duel-sim.ts after changing a number. */
import type { FiringArc, ShipClass, Weapon } from '../../types';
import { PLAYABLE_SHIP_ARCHETYPES } from '../ShipArchetypeDefinitions';

export type LoadoutId = 'broadside' | 'cannons';
export type SkillId = 'easy' | 'normal' | 'hard';

export interface Loadout {
  id: LoadoutId;
  name: string;
  pitch: string;
  /** How to fly it, one line each. */
  tips: string[];
  /** Distance at which it fights best. */
  distance: number;
  weapons: Weapon[];
}

// Few and heavy shots, because the pilot presses a key for each
const gun = (id: string, name: string, facing: number, arc: number, firingArc: FiringArc, rest: Partial<Weapon>): Weapon => ({
  id, name, type: 'phaser_beam', firingArc, localFacingAngle: facing, arcAngleDegrees: arc,
  baseDamage: 80, cooldown: 4, currentCooldown: 0, energyCost: 0, range: 85, color: '#38bdf8', isTorpedo: false, thickness: 2.2, soundName: 'phaser', ...rest,
});
const foreArray = gun('duel_fore_array', 'Fore Beam Array', 0, 250, 'forward_250', {});
const aftArray = gun('duel_aft_array', 'Aft Beam Array', Math.PI, 250, 'aft_250', {});
const cannons = gun('duel_cannons', 'Fore Cannons', 0, 120, 'forward_120', { type: 'heavy_cannon', baseDamage: 132, cooldown: 4, range: 70, color: '#f97316', isPulse: true, pulseCount: 4 });
/** A quarter of its damage counts against a shield, three times as much against the bare hull. */
const torpedo = gun('duel_torpedo', 'Torpedo', 0, 90, 'forward_90', {
  type: 'photon_torpedo', baseDamage: 110, cooldown: 12, range: 85, color: '#eab308', isTorpedo: true, guided: { speed: 17, turn: 26, life: 7 },
});

export const LOADOUTS: Record<LoadoutId, Loadout> = {
  broadside: {
    id: 'broadside', name: 'Broadside', distance: 52,
    pitch: 'Two wide beam arrays. Show the enemy your left or right side and fire both at once.',
    tips: ['Sail past instead of straight at them', 'Change sides before a shield gives out', 'Swing the nose in for a torpedo when one of their sides is open'],
    weapons: [foreArray, aftArray, torpedo],
  },
  cannons: {
    id: 'cannons', name: 'Cannons', distance: 36,
    pitch: 'Heavy cannons across the front, with less range, and one beam array that covers your back.',
    tips: ['Get close, the cannons reach 70 m', 'Angle the ship: they still reach past a fresh left or right side', 'Turn away when you are worn, the rear beams still reach'],
    weapons: [cannons, aftArray, torpedo],
  },
};

const base = PLAYABLE_SHIP_ARCHETYPES.vanguard_brawler;
/** Both captains fly this ship. It handles like the tank of the Leviathan fight. */
export const CRUISER: ShipClass = {
  ...(base as unknown as ShipClass), id: 'duel_cruiser', name: 'Meridian Cruiser', maxHull: 950, maxShieldPerArc: 1100, weaponSlots: [],
};

/** Share of one full side that comes back per second. Much more and an even fight never ends. */
export const STREAM = 0.0105;
export const INTERCEPT = { cooldown: 14, reach: 60 };
/** A side with less than this share left counts as open. */
export const OPEN = 0.2;

export interface Skill {
  id: SkillId;
  name: string;
  text: string;
  /** Seconds between two looks at the situation. */
  think: number;
  /** How far off its judgement can be. */
  noise: number;
  /** How much it cares about the state of its own shield. By far the most important number here. */
  care: number;
  /** Lets a worn side recharge. */
  recharges: boolean;
  /** Keeps the torpedo for an open side. */
  patient: boolean;
  /** Chance to see a torpedo coming in time. */
  alert: number;
  /** Seconds until it fires a gun that is ready and on target. */
  trigger: number;
}

/** The ships are equal. Only the captain gets better. */
export const SKILLS: Record<SkillId, Skill> = {
  easy: { id: 'easy', name: 'Easy', text: 'Slow on the trigger, wastes torpedoes', think: 3.5, noise: 1, care: 0, recharges: false, patient: false, alert: 0, trigger: 1 },
  normal: { id: 'normal', name: 'Normal', text: 'Turns a fresh side to you', think: 1.8, noise: 0.45, care: 0.3, recharges: true, patient: true, alert: 0.5, trigger: 0.35 },
  hard: { id: 'hard', name: 'Hard', text: 'Uses every opening', think: 0.7, noise: 0.08, care: 0.7, recharges: true, patient: true, alert: 0.95, trigger: 0.15 },
};
