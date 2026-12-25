import type { ShipEntity, Weapon } from '../types';
import { SpaceCombatEngine } from './spaceCombatEngine';

/** A weapon and its cooldown, for the display. */
export interface Gun { name: string; wait: number; total: number; hint?: string; /** It cannot hit the target from here. */ idle?: boolean }

const SHORT: Record<string, string> = {
  brawler_fore_shield_stripper: 'Bow beam',
  brawler_port_pulse_battery: 'Left guns',
  brawler_starboard_pulse_battery: 'Right guns',
  dragoon_omnidirectional_turret: 'Turret',
  support_defensive_phaser: 'Light guns',
  carrier_twin_pdc: 'Twin cannons',
  recon_light_pulse: 'Light guns',
  furtive_disruptor_pulse: 'Cannon',
  duel_fore_array: 'Fore beams',
  duel_aft_array: 'Rear beams',
  duel_cannons: 'Cannons',
};

export const isHeal = (w: Weapon): boolean => !!(w.isHealHull || w.isHealShield);
export const gunName = (w: Weapon): string => SHORT[w.id] ?? w.name;

/** Whether a weapon can hit from here. */
export const bears = (ship: ShipEntity, target: { position: ShipEntity['position'] }, w: Weapon): boolean =>
  Math.hypot(target.position.x - ship.position.x, target.position.z - ship.position.z) <= w.range &&
  SpaceCombatEngine.isInFiringArc(ship.position, ship.rotation.y, target.position, w.firingArc, w);

/** The weapons that fire by themselves or in volleys. Plasma and healing beams have their own buttons. */
export const gunsOf = (ship: ShipEntity, target?: ShipEntity | null): Gun[] =>
  ship.weapons.filter((w) => !w.isTorpedo && !isHeal(w)).map((w) => ({ name: gunName(w), wait: Math.max(0, w.currentCooldown), total: w.cooldown, idle: !!target && !bears(ship, target, w) }));

/** What the pilot has to do so that a gun reaches the target. */
export function whyNoGun(ship: ShipEntity, target: ShipEntity, guns = ship.weapons.filter((w) => !w.isTorpedo && !isHeal(w))): string | null {
  const far = Math.hypot(target.position.x - ship.position.x, target.position.z - ship.position.z);
  const near = guns.filter((w) => far <= w.range - 1);
  if (!near.length) return 'Too far away, fly closer';
  const bears = (turn: number) => near.some((w) => SpaceCombatEngine.isInFiringArc(ship.position, ship.rotation.y + turn, target.position, w.firingArc, w));
  for (let turn = 0; turn < Math.PI; turn += 0.1) {
    if (bears(turn)) return turn ? 'Turn left to aim' : null;
    if (bears(-turn)) return 'Turn right to aim';
  }
  return null;
}
