/**
 * The Halberd: a plain ship to test how shields and hulls play together. It has two weapons and nothing on E, Q and F.
 * One beam covers both sides and breaks shields, the torpedo in the bow does the work on the bare hull.
 */
import type { Weapon } from '../../types';
import type { WarShip } from './tricks';

const none = { name: '', hint: '' };

/** One gun with one key and one reload, that shoots to the left and to the right. */
const BEAM: Weapon = {
  id: 'halberd_beam', name: 'Side beam', type: 'phaser_beam', firingArc: 'broadside', arcAngleDegrees: 90,
  baseDamage: 240, against: { shield: 1, hull: 0.25 }, cooldown: 3.5, currentCooldown: 0, energyCost: 0, range: 60,
  color: '#3fb4ff', isTorpedo: false, thickness: 2.2, soundName: 'phaser', mountAt: [2.4, 1, -0.5],
};
const TORPEDO: Weapon = {
  id: 'halberd_torpedo', name: 'Bow torpedo', type: 'photon_torpedo', firingArc: 'mount_bow', arcAngleDegrees: 45, localFacingAngle: 0,
  baseDamage: 520, against: { shield: 0.1, hull: 1 }, cooldown: 5, currentCooldown: 0, energyCost: 0, range: 70,
  color: '#5be58c', isTorpedo: true, guided: { speed: 60, turn: 120, life: 1.6 }, soundName: 'torpedo', mountAt: [0, -0.1, 5],
};

export const HALBERD: WarShip = {
  classId: 'trial_halberd', title: 'Halberd', role: 'Test ship', plain: true,
  pitch: 'Break a shield with the beam on your sides, then point the bow at the gap and fire the torpedo.',
  hull: 760, shield: 170, ranges: 60, weapons: {}, guns: [BEAM, TORPEDO],
  skill: none, special: { ...none, ability: '', cooldown: 0 },
};
