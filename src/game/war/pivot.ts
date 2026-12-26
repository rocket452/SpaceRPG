/**
 * The Pivot: a ship that always has a shot. It has three weapons and nothing on E, Q and F.
 * A beam at the front and a beam at the back reach most of the way round and overlap on both sides, so a side to the
 * enemy breaks the shield twice as fast. The torpedo in the nose does the work on the bare hull.
 */
import type { Weapon } from '../../types';
import type { WarShip } from './tricks';

const none = { name: '', hint: '' };

const beam = (id: string, name: string, facing: number, range: number, color: string, mountAt: [number, number, number]): Weapon => ({
  id, name, type: 'phaser_beam', firingArc: facing ? 'mount_stern' : 'mount_bow', arcAngleDegrees: 240, localFacingAngle: facing,
  baseDamage: 125, against: { shield: 1, hull: 0.25 }, cooldown: 3.5, currentCooldown: 0, energyCost: 0, range,
  color, isTorpedo: false, thickness: 1.4, soundName: 'phaser', mountAt, mirrored: true,
});
const FRONT = beam('pivot_front', 'Front beam', 0, 60, '#3fb4ff', [1.14, 0.25, 1.65]);
const REAR = beam('pivot_rear', 'Rear beam', Math.PI, 54, '#5be58c', [1.33, 0.25, -0.97]);
const TORPEDO: Weapon = {
  id: 'pivot_torpedo', name: 'Nose torpedo', type: 'photon_torpedo', firingArc: 'mount_bow', arcAngleDegrees: 45, localFacingAngle: 0,
  baseDamage: 425, against: { shield: 0.1, hull: 1 }, cooldown: 5.5, currentCooldown: 0, energyCost: 0, range: 70,
  color: '#ff86d0', isTorpedo: true, guided: { speed: 60, turn: 120, life: 1.6 }, soundName: 'torpedo', mountAt: [0, -0.25, 3],
};

export const PIVOT: WarShip = {
  classId: 'twin_pivot', title: 'Pivot', role: 'Escort', plain: true,
  pitch: 'Turn a side to the enemy and break its shield with both beams, then turn the nose to the gap and fire the torpedo.',
  hull: 690, shield: 155, ranges: 60, weapons: {}, guns: [FRONT, REAR, TORPEDO],
  skill: none, special: { ...none, ability: '', cooldown: 0 },
};
