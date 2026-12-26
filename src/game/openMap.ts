/** A map with rules of its own that runs on the usual engine: Haven Reach, the combat test and the war. */
import type { Projectile, ShipEntity, Weapon } from '../types';
import type { AimedGun } from './gunnery';
import type { SpaceCombatEngine } from './spaceCombatEngine';

interface Spot { x: number; z: number }

/** What the engine asks such a map. */
export interface OpenMap {
  /** Stands still while a menu is open. */
  paused: boolean;
  /** Nobody fights the player. */
  readonly calm: boolean;
  /** Leads a course around things that are in the way. */
  bend(heading: number, far: number): number;
  /** The guns of the player and whom each would hit from here. */
  guns(): AimedGun[];
  /** One press of a fire key. */
  fire(engine: SpaceCombatEngine, which?: number): void;
  /** What the damage of a shot of the player is multiplied by. */
  loaded(weapon: Weapon): number;
  /** Every hit passes through here. Returns true when it is dealt with, otherwise the usual rules apply. */
  interceptDamage(
    engine: SpaceCombatEngine, shooter: ShipEntity, target: ShipEntity, raw: number, weapon: string,
    at: { x: number; y: number; z: number } | undefined, duration: number, beamId?: string
  ): boolean;
  /** Keeps a ship from being destroyed. */
  saves(ship: ShipEntity): boolean;
  /** Where a torpedo has to go to reach a side without a shield, measured from the middle of its target. */
  wayIn(ship: ShipEntity, from: Spot): Spot | undefined;
  /** Sends off missiles that fly in a bow, see `Weapon.bends`. */
  launch?(shooter: ShipEntity, weapon: Weapon, damage: number, target: ShipEntity): void;
  /** Moves a shot that belongs to the map, see `Projectile.own`. Returns true when it is gone. */
  fly?(shot: Projectile, dt: number, engine: SpaceCombatEngine): boolean;
  update(dt: number, engine: SpaceCombatEngine): void;
}
