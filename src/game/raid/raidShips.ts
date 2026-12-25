/** Builds the ships of the raid: crew, boss and motes. */
import type { ShieldArcs, ShipClass, ShipEntity } from '../../types';
import { PLAYABLE_SHIP_ARCHETYPES } from '../ShipArchetypeDefinitions';
import { BOSS_NAME, LEVELS, Difficulty, RAID, RaidShip } from './raidData';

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
  const ship = build(id, name, 'alpha', { modelType: kit.model, maxHull: kit.hull, maxSpeed: kit.speed, turnRate: kit.turn }, kit.shield);
  ship.isPlayer = isPlayer;
  ship.raidRole = kit.role === 'healer' ? 'support' : kit.role;
  return ship;
}

export function buildBoss(difficulty: Difficulty): ShipEntity {
  const ship = build('caldrith', BOSS_NAME, 'beta', { modelType: 'boss_caldrith', maxHull: RAID.hull * LEVELS[difficulty].hull, maxSpeed: 0, turnRate: RAID.turn }, RAID.face[0] * LEVELS[difficulty].hull);
  ship.raidRole = 'boss';
  return ship;
}

/** Motes are used again and again, so that their models are ready from the start. */
export function buildMote(index: number): ShipEntity {
  const ship = build(`mote_${index}`, 'Mote', 'beta', { modelType: 'raid_mote', maxHull: RAID.motes.hull, maxSpeed: RAID.motes.speed, turnRate: 90 }, 0);
  ship.isMinion = true;
  ship.isDestroyed = true;
  return ship;
}
