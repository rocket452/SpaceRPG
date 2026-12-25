/** Builds the ships of a raid: crew, boss and small enemies. */
import type { ModelType, ShieldArcs, ShipClass, ShipEntity } from '../../types';
import { PLAYABLE_SHIP_ARCHETYPES } from '../ShipArchetypeDefinitions';
import type { RaidShip } from './crewData';
import type { Minion } from './RaidBattle';

const arcs = (max: number): ShieldArcs => ({
  front: { current: max, max }, starboard: { current: max, max }, back: { current: max, max }, port: { current: max, max },
});

function build(id: string, name: string, team: 'alpha' | 'beta', parts: Partial<ShipClass> & Pick<ShipClass, 'modelType' | 'maxHull'>, shield: number): ShipEntity {
  const shipClass = {
    ...PLAYABLE_SHIP_ARCHETYPES.micro_recon_drone_creep, name, weaponSlots: [], abilities: [], assetModelPath: '', maxShieldPerArc: shield, ...parts, id: parts.modelType,
  } as ShipClass;
  return {
    id, name, isPlayer: false, team, faction: team === 'alpha' ? 'federation' : 'romulan', shipClass,
    position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, speed: 0, targetSpeed: 0,
    hull: shipClass.maxHull, maxHull: shipClass.maxHull, shields: arcs(shield),
    subsystems: { weapons: 100, shields: 100, engines: 100, auxiliary: 100 },
    power: { weapons: 50, shields: 50, engines: 50, auxiliary: 50 }, powerPreset: 'balanced',
    weapons: [], abilities: [], targetId: null, targetedSubsystem: null, isDestroyed: false,
  };
}

export function buildCrewShip(id: string, name: string, kit: RaidShip, isPlayer: boolean): ShipEntity {
  const { maxSpeed, turnRate, acceleration, mass } = PLAYABLE_SHIP_ARCHETYPES[kit.flies];
  const ship = build(id, name, 'alpha', { modelType: kit.model, maxHull: kit.hull, maxSpeed, turnRate, acceleration, mass }, kit.shield);
  ship.isPlayer = isPlayer;
  ship.raidRole = kit.role === 'healer' ? 'support' : kit.role;
  return ship;
}

/** `turnRate` and speed do not matter: each raid moves its boss itself. */
export function buildBoss(id: string, name: string, modelType: ModelType, hull: number, shield: number): ShipEntity {
  const ship = build(id, name, 'beta', { modelType, maxHull: hull, maxSpeed: 0, turnRate: 0 }, shield);
  ship.raidRole = 'boss';
  return ship;
}

/** Waits unseen until it is needed. */
export function buildMinion(id: string, name: string, modelType: ModelType, hull: number): Minion {
  const ship = build(id, name, 'beta', { modelType, maxHull: hull, maxSpeed: 0, turnRate: 90 }, 0);
  ship.isMinion = true;
  ship.isDestroyed = true;
  return { ship, flying: false, slow: 0, lured: null, age: 0 };
}
