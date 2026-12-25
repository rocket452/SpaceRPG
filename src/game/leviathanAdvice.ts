/** One instruction at a time for the pilot in the Leviathan fight. */
import type { ShieldArcKey, ShipEntity } from '../types';
import type { BossRaidModeController } from './BossRaidModeController';

export interface Advice { text: string; color: string; left?: number; urgent?: boolean }

export const SIDE_NAME: Record<ShieldArcKey, string> = { front: 'front', port: 'left', starboard: 'right', back: 'back' };
/** Short names of the crew. */
export const callName = (ship: ShipEntity): string => (ship.raidRole === 'tank' ? 'Vanguard' : ship.raidRole === 'dps' ? 'Dragoon' : 'Sanctuary');

const BEAM = '#ff8b7a';
const SAFE = '#7fd4ff';
const OPEN = '#ffd76a';
const MEND = '#7ef0b8';

export function adviseLeviathan(raid: BossRaidModeController, me: ShipEntity): Advice | null {
  const { targetedAttack: beam, tankShip, fire, generators } = raid;
  if (me.isDestroyed || raid.matchResult !== 'in_progress') return null;
  const tank = me.raidRole === 'tank';

  if (beam.state === 'charging') {
    const target = raid.beamTarget;
    const left = Math.max(0, beam.chargeTimer);
    if (target.id === me.id) {
      if (tank) return { text: 'The beam is aimed at you. Turn your strongest side to it', color: BEAM, left, urgent: true };
      if (beam.isIntercepted) return { text: 'The Vanguard covers you. Stay here', color: SAFE, left };
      return tankShip.isDestroyed
        ? { text: 'The beam is aimed at you. Turn your strongest side to it', color: BEAM, left, urgent: true }
        : { text: 'The beam is aimed at you. Get behind the Vanguard', color: BEAM, left, urgent: true };
    }
    if (tank && target.id !== tankShip.id) {
      return beam.isIntercepted
        ? { text: `You block the beam for the ${callName(target)}. Hold this spot`, color: SAFE, left }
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
  if (open) return { text: `Its ${SIDE_NAME[open.arc]} side has no shield. Attack there`, color: OPEN, left: open.timer };
  if (raid.isBeamGrowing) return { text: 'The beam gets stronger until a generator breaks', color: BEAM, urgent: true };
  if (me.raidRole === 'dps') return { text: 'Break a shield generator with a charged Plasma Shot', color: OPEN };
  return null;
}
