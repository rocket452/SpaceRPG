/** Flat geometry on the plane where all ships fly. Angles are bearings: 0 points along +Z, a quarter turn along +X. */
import type { ShieldArcKey, ShipEntity } from '../../types';
import { SpaceCombatEngine } from '../spaceCombatEngine';

export interface Spot { x: number; z: number }

export const CENTRE: Spot = { x: 0, z: 0 };
export const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
export const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
export const bearing = (from: Spot, to: Spot) => Math.atan2(to.x - from.x, to.z - from.z);
export const polar = (angle: number, radius: number): Spot => ({ x: Math.sin(angle) * radius, z: Math.cos(angle) * radius });
export const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
export const roll = (low: number, high: number) => low + Math.random() * (high - low);

/** The side of a ship that faces a spot. */
export const sideToward = (ship: ShipEntity, at: Spot): ShieldArcKey => SpaceCombatEngine.calculateShieldArcHit(ship.position, ship.rotation.y, { x: at.x, y: 0, z: at.z });
