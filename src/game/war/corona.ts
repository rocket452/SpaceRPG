/**
 * The Corona: the ship that turns best of all, with thin shields. It has two weapons and nothing on E, Q and F.
 * The nose fires bursts of three rounds on the way in, and the torpedo leaves behind the ship once it has flown past.
 */
import type { Weapon } from '../../types';
import type { WarShip } from './tricks';

const none = { name: '', hint: '' };

const CANNON: Weapon = {
  id: 'corona_cannon', name: 'Burst cannon', type: 'heavy_cannon', firingArc: 'mount_bow', arcAngleDegrees: 45, localFacingAngle: 0,
  baseDamage: 180, cooldown: 3, currentCooldown: 0, energyCost: 0, range: 58,
  color: '#3fb4ff', isTorpedo: false, isPulse: true, pulseCount: 3, pulseGap: 0.16, thickness: 1.4, soundName: 'phaser', mountAt: [0, -0.35, 3.7],
};
const TORPEDO: Weapon = {
  id: 'corona_torpedo', name: 'Aft torpedo', type: 'photon_torpedo', firingArc: 'mount_stern', arcAngleDegrees: 45, localFacingAngle: Math.PI,
  baseDamage: 420, against: { shield: 0.1, hull: 1 }, cooldown: 7, currentCooldown: 0, energyCost: 0, range: 65,
  color: '#5be58c', isTorpedo: true, guided: { speed: 30, turn: 60, life: 3 }, soundName: 'torpedo', mountAt: [0, -0.45, -3],
};

export const CORONA: WarShip = {
  classId: 'sunring_corona', title: 'Corona', role: 'Dart', plain: true,
  pitch: 'Fires three rounds from the nose, turns faster than any other ship, and leaves a torpedo behind for whoever it flies past.',
  hull: 580, shield: 135, ranges: 58, weapons: {}, guns: [CANNON, TORPEDO],
  skill: none, special: { ...none, ability: '', cooldown: 0 },
};
