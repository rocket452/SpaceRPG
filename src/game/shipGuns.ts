import type { ShipEntity, Weapon } from '../types';

/** A weapon and its cooldown, for the display. */
export interface Gun { name: string; wait: number; total: number; hint?: string }

const SHORT: Record<string, string> = {
  brawler_fore_shield_stripper: 'Bow beam',
  brawler_port_pulse_battery: 'Left guns',
  brawler_starboard_pulse_battery: 'Right guns',
  dragoon_omnidirectional_turret: 'Turret',
  support_defensive_phaser: 'Light guns',
  carrier_twin_pdc: 'Twin cannons',
  recon_light_pulse: 'Light guns',
  furtive_disruptor_pulse: 'Cannon',
};

export const isHeal = (w: Weapon): boolean => !!(w.isHealHull || w.isHealShield);
export const gunName = (w: Weapon): string => SHORT[w.id] ?? w.name;

/** The weapons that fire by themselves or in volleys. Plasma and healing beams have their own buttons. */
export const gunsOf = (ship: ShipEntity): Gun[] =>
  ship.weapons.filter((w) => !w.isTorpedo && !isHeal(w)).map((w) => ({ name: gunName(w), wait: Math.max(0, w.currentCooldown), total: w.cooldown }));
