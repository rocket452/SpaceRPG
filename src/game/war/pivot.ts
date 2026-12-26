/**
 * The Pivot: the turret ship. It has two weapons and nothing on E, Q and F.
 * Both turrets fire in every direction, so it never has to turn to shoot. It turns to protect itself instead: whenever
 * a shield side is low, a fresh one goes to the enemy. For that its guns hit less hard and do not reach as far.
 */
import type { Weapon } from '../../types';
import type { WarShip } from './tricks';

const none = { name: '', hint: '' };

const turret = { firingArc: 'broadside_360', arcAngleDegrees: 360, currentCooldown: 0, energyCost: 0, range: 50, isTorpedo: false, soundName: 'phaser' } as const;
const BEAM: Weapon = {
  ...turret, id: 'pivot_beam', name: 'Beam turret', type: 'phaser_beam',
  baseDamage: 135, against: { shield: 1, hull: 0.25 }, cooldown: 3.5, color: '#3fb4ff', thickness: 1.6, mountAt: [0, 0.53, 1.57], barrel: 2.1,
};
const CANNON: Weapon = {
  ...turret, id: 'pivot_cannon', name: 'Cannon turret', type: 'heavy_cannon', isPulse: true, pulseCount: 2, pulseGap: 0.2,
  baseDamage: 290, against: { shield: 0.1, hull: 1 }, cooldown: 5, color: '#5be58c', thickness: 1.8, mountAt: [0, 0.82, -1.19], barrel: 1.85,
};

export const PIVOT: WarShip = {
  classId: 'twin_pivot', title: 'Pivot', role: 'Turrets', plain: true,
  pitch: 'Both turrets fire in every direction. Turn a fresh shield side to the enemy whenever one gets low, and keep shooting.',
  hull: 640, shield: 200, ranges: 50, weapons: {}, guns: [BEAM, CANNON],
  skill: none, special: { ...none, ability: '', cooldown: 0 },
};
