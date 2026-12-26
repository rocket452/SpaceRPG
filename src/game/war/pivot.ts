/**
 * The Pivot: the missile ship. It has two weapons, no arcs, and nothing on E, Q and F.
 * It never has to point at anything. Its heading bends the missiles instead (missiles.ts), so the pilot picks the shield side
 * of the enemy that they hit: first a swarm that breaks it, then the heavy missile through the gap. Up close it is helpless.
 */
import type { Weapon } from '../../types';
import type { WarShip } from './tricks';

const none = { name: '', hint: '' };

const missile = { firingArc: 'broadside_360', arcAngleDegrees: 360, currentCooldown: 0, energyCost: 0, range: 80, isTorpedo: true, soundName: 'torpedo' } as const;
const SWARM: Weapon = {
  ...missile, id: 'pivot_swarm', name: 'Swarm', type: 'photon_torpedo', bends: { speed: 40, shots: 4, least: 25 },
  baseDamage: 240, against: { shield: 1, hull: 0.25 }, cooldown: 4.5, color: '#3fb4ff', mountAt: [1.3, 0.75, 0.9],
};
const HEAVY: Weapon = {
  ...missile, id: 'pivot_heavy', name: 'Heavy missile', type: 'quantum_torpedo', bends: { speed: 40, shots: 1, least: 25 },
  baseDamage: 460, against: { shield: 0.1, hull: 1 }, cooldown: 6, color: '#5be58c', mountAt: [0, 0.9, 1.6],
};

export const PIVOT: WarShip = {
  classId: 'twin_pivot', title: 'Pivot', role: 'Missiles', plain: true,
  pitch: 'Turn the ship to bend its missiles around the enemy, and hit the shield side that you want.',
  hull: 560, shield: 120, ranges: 80, weapons: {}, guns: [SWARM, HEAVY],
  skill: none, special: { ...none, ability: '', cooldown: 0 },
};
