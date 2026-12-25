/** One instruction at a time for the pilot in the Leviathan fight. */
import type { ShieldArcKey, ShipEntity } from '../types';
import type { BossRaidModeController } from './BossRaidModeController';
import { GROUND_TUNING } from './burningGround';

export interface Advice { text: string; color: string; left?: number; urgent?: boolean }

export const SIDE_NAME: Record<ShieldArcKey, string> = { front: 'front', port: 'left', starboard: 'right', back: 'back' };
/** Short names of the crew. */
export const callName = (ship: ShipEntity): string => (ship.raidRole === 'tank' ? 'Vanguard' : ship.raidRole === 'dps' ? 'Dragoon' : 'Sanctuary');

const BEAM = '#ff8b7a';
const SAFE = '#7fd4ff';
const OPEN = '#ffd76a';
const MEND = '#7ef0b8';
const FIRE = '#ff9a5c';

export function adviseLeviathan(raid: BossRaidModeController, me: ShipEntity): Advice | null {
  const { targetedAttack: beam, tankShip, fire, generators } = raid;
  if (me.isDestroyed || raid.matchResult !== 'in_progress') return null;
  const tank = me.raidRole === 'tank';

  // Out of the fire first, unless this is the ship that has to hold its place for a friend
  const lane = raid.ground.laneAt(me.position);
  const blocking = tank && beam.state === 'charging' && raid.beamTarget.id !== me.id;
  if (lane && !blocking) {
    const left = GROUND_TUNING.delay - lane.age;
    return left > 0 ? { text: 'This ground is about to burn. Fly on', color: FIRE, left, urgent: true } : { text: 'The ground burns here. Get out of it', color: FIRE, urgent: true };
  }

  if (beam.state === 'charging') {
    const target = raid.beamTarget;
    const left = Math.max(0, beam.chargeTimer);
    if (target.id === me.id) {
      if (tank) return { text: 'The beam is aimed at you. Turn your strongest side to it', color: BEAM, left, urgent: true };
      if (beam.isIntercepted) return { text: 'The Vanguard covers you. Stay here, then fly on', color: SAFE, left };
      return tankShip.isDestroyed
        ? { text: 'The beam is aimed at you. Turn your strongest side to it', color: BEAM, left, urgent: true }
        : { text: 'The beam is aimed at you. Get behind the Vanguard', color: BEAM, left, urgent: true };
    }
    if (tank && target.id !== tankShip.id) {
      return beam.isIntercepted
        ? { text: `You block the beam for the ${callName(target)}. Hold this spot, then fly on`, color: SAFE, left }
        : { text: `Fly between the Leviathan and the ${callName(target)}`, color: BEAM, left, urgent: true };
    }
  }

  if (me.raidRole === 'support') {
    const burning = fire && raid.getSurvivors().find((s) => s.id === fire.shipId);
    if (burning) return { text: `The ${burning === me ? 'fire is on your own ship' : `${callName(burning)} is on fire`}. ${fire.repairsLeft} more hull repairs put it out`, color: '#ffb066', urgent: true };
    const weak = raid.getSurvivors().filter((s) => s.hull / s.maxHull < 0.55).sort((a, b) => a.hull / a.maxHull - b.hull / b.maxHull)[0];
    if (weak) return { text: `Repair the ${weak === me ? 'hull of your own ship' : callName(weak)}`, color: MEND };
    return null;
  }

  const next = beam.state === 'idle' && beam.cooldownTimer < 6 ? raid.nextBeamTarget : null;
  if (tank && next && next.id !== me.id) return { text: `The next beam goes for the ${callName(next)}. Get in front of it`, color: SAFE, left: Math.max(0, beam.cooldownTimer) };

  const open = generators.filter((g) => g.state === 'open').sort((a, b) => b.timer - a.timer)[0];
  // Facing the boss, growing bearings are to the right
  if (open) {
    const where = open === raid.turningSide ? `turns away. Follow it to the ${raid.turnWay > 0 ? 'right' : 'left'}` : 'has no shield. Attack there';
    return { text: `Its ${SIDE_NAME[open.arc]} side is open and ${where}`.replace('is open and has', 'has'), color: OPEN, left: open.timer };
  }
  if (raid.isBeamGrowing) return { text: 'The beam gets stronger until a generator breaks', color: BEAM, urgent: true };
  if (me.raidRole === 'dps') return { text: 'Break a shield generator with a charged Plasma Shot', color: OPEN };
  return null;
}
