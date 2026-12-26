import type { ShipEntity, Weapon } from '../types';
import { ShipModelBuilder } from './shipModelBuilder';
import { SpaceCombatEngine } from './spaceCombatEngine';

const SHORT: Record<string, string> = {
  brawler_fore_shield_stripper: 'Bow beam',
  brawler_port_pulse_battery: 'Left guns',
  brawler_starboard_pulse_battery: 'Right guns',
  dragoon_omnidirectional_turret: 'Turret',
  support_defensive_phaser: 'Light guns',
  magpie_claws: 'Bow claws',
  magpie_tail: 'Tail gun',
  harrow_rails: 'Rail guns',
  harrow_port_gun: 'Left gun',
  harrow_starboard_gun: 'Right gun',
  rampart_bow: 'Bow battery',
  rampart_port_turret: 'Left turret',
  rampart_starboard_turret: 'Right turret',
  kestrel_pulse_left: 'Left pulse', kestrel_spine: 'Kinetic', kestrel_pulse_right: 'Right pulse',
  osprey_left: 'Left laser', osprey_right: 'Right laser',
  mason_turret: 'Light turret',
  mason_cutter: 'Bow cutter',
  carrier_twin_pdc: 'Twin cannons',
  recon_light_pulse: 'Light guns',
  furtive_disruptor_pulse: 'Cannon',
  duel_fore_array: 'Fore beams',
  duel_aft_array: 'Rear beams',
  duel_cannons: 'Cannons',
};

export const isHeal = (w: Weapon): boolean => !!(w.isHealHull || w.isHealShield);
/** Fired with the gun keys: every gun, and torpedoes from the shipyard. The others have keys of their own. */
export const isGun = (w: Weapon): boolean => (!w.isTorpedo || !!w.disables) && !isHeal(w);
export const gunName = (w: Weapon): string => SHORT[w.id] ?? w.name;

/** Whether a weapon can hit from here. */
export const bears = (ship: ShipEntity, target: { position: ShipEntity['position'] }, w: Weapon): boolean =>
  Math.hypot(target.position.x - ship.position.x, target.position.z - ship.position.z) <= w.range &&
  SpaceCombatEngine.isInFiringArc(ship.position, ship.rotation.y, target.position, w.firingArc, w);

/** What the pilot has to do so that a gun reaches the target. */
export function whyNoGun(ship: ShipEntity, target: ShipEntity, guns = ship.weapons.filter(isGun)): string | null {
  if (!guns.length) return 'No weapon mounted';
  const edge = target.craft?.station ? ShipModelBuilder.getShieldRadius(target.shipClass.modelType) : 0;
  const far = Math.hypot(target.position.x - ship.position.x, target.position.z - ship.position.z) - edge;
  const near = guns.filter((w) => far <= w.range - 1);
  if (!near.length) return 'Too far away, fly closer';
  const bears = (turn: number) => near.some((w) => SpaceCombatEngine.aimAt({ ...ship, rotation: { ...ship.rotation, y: ship.rotation.y + turn } }, w, target));
  for (let turn = 0; turn < Math.PI; turn += 0.1) {
    if (bears(turn)) return turn ? 'Turn left to aim' : null;
    if (bears(-turn)) return 'Turn right to aim';
  }
  return null;
}
