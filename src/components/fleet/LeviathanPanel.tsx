import React from 'react';
import { Crosshair, Eye, Flame, Heart, Shield, Zap } from 'lucide-react';
import { BossRaidModeController, RAID_TUNING } from '../../game/BossRaidModeController';
import { callName, SIDE_NAME } from '../../game/leviathanAdvice';
import type { ShieldArcKey, ShipEntity } from '../../types';
import { Bar, PANEL, percent } from '../hudParts';
import { CastBar } from '../raid/BossPanel';
import { ShieldArcs, shieldColor } from '../ShieldArcs';

const SIDES: ShieldArcKey[] = ['front', 'left', 'right', 'back'].map((name) => (Object.keys(SIDE_NAME) as ShieldArcKey[]).find((side) => SIDE_NAME[side] === name)!);
const LOOK = { tank: { icon: Shield, color: '#ffc24d' }, dps: { icon: Crosshair, color: '#7fd4ff' }, support: { icon: Heart, color: '#7ef0b8' } };
const lookOf = (ship: ShipEntity) => LOOK[ship.raidRole as keyof typeof LOOK];

/** Hull, shield sides and next beam of the Leviathan. */
export const LeviathanPanel: React.FC<{ raid: BossRaidModeController; targetId: string | null; tight?: boolean; onSelect: (id: string) => void }> = ({ raid, targetId, tight, onSelect }) => {
  const { bossShip: boss, targetedAttack: beam, generators } = raid;
  const charging = beam.state === 'charging';
  const aimed = raid.matchResult !== 'in_progress' ? null : charging ? raid.beamTarget : raid.nextBeamTarget;
  const power = Math.round(raid.beamPower * 100);
  return (
    <>
      <div className={`${PANEL} px-3 pb-2.5 pt-2`}>
        <button onClick={() => onSelect(boss.id)} title="Target the Leviathan" className="pointer-events-auto flex w-full items-baseline justify-between text-sm">
          <span className="font-bold text-[#ffd9d0]">Omega Leviathan</span>
          <span className="tabular-nums text-slate-200">{Math.max(0, (100 * boss.hull) / boss.maxHull).toFixed(1)}%</span>
        </button>
        <div className="mt-1 h-4 overflow-hidden rounded bg-black/60">
          <div className="h-full" style={{ width: percent(boss.hull, boss.maxHull), background: 'linear-gradient(#e2705f, #a53a30)' }} />
        </div>
        <div className={`mt-2 grid grid-cols-4 ${tight ? 'gap-1' : 'gap-2'}`}>
          {SIDES.map((side) => {
            const { state, timer, ship } = generators.find((g) => g.arc === side)!;
            const arc = boss.shields[side];
            const open = state === 'open';
            const online = state === 'online';
            const aimedAt = targetId === ship.id && online;
            return (
              <button key={side} onClick={() => onSelect(online ? ship.id : boss.id)}
                title={online ? `Target the generator behind the ${SIDE_NAME[side]} shield` : 'Target the Leviathan'}
                className={`pointer-events-auto rounded-lg border ${tight ? 'px-1.5' : 'px-2'} py-1 text-left ${open ? 'border-amber-200 bg-[#4a3a12]/90' : aimedAt ? 'border-cyan-300 bg-[#12384a]' : 'border-transparent bg-black/45 hover:bg-[#12384a]/80'}`}>
                <span className="flex justify-between gap-1 whitespace-nowrap text-xs">
                  <span className={`font-semibold capitalize ${open ? 'text-[#ffe2a0]' : 'text-sky-200'}`}>{SIDE_NAME[side]}</span>
                  <span className={`tabular-nums ${open ? 'font-semibold text-amber-200' : 'text-slate-200'}`}>
                    {open ? <span className={tight ? 'max-sm:hidden' : ''}>{tight ? '' : 'Open '}{Math.ceil(timer)} s</span> : tight ? null : online ? <span title="Strength of its generator"><Zap size={11} className="mb-0.5 mr-0.5 inline text-amber-300" />{Math.round((100 * ship.hull) / ship.maxHull)}%</span> : `Back ${Math.ceil(timer)} s`}
                  </span>
                </span>
                <span className="mt-1 block h-2 overflow-hidden rounded bg-black/60">
                  <span className="block h-full" style={{ width: open ? percent(timer, RAID_TUNING.generator.openTime) : percent(arc.current, arc.max), background: open ? '#ffd76a' : shieldColor(arc.current / (arc.max || 1)) }} />
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {aimed && (
        <div className="mx-auto mt-1.5 max-w-[420px]">
          {charging ? (
            <CastBar icon={beam.isIntercepted ? Shield : Zap} name={tight ? 'Beam' : 'Obliteration Beam'} color={beam.isIntercepted ? '#3f9f78' : '#d2564a'} part={1 - beam.chargeTimer / beam.maxChargeTime}>
              <span className="ml-auto">{beam.isIntercepted ? 'blocked by the Vanguard' : `at the ${callName(aimed)}`}{power > 100 && `, ${power}%`}</span>
            </CastBar>
          ) : beam.state === 'idle' && (
            <div className="rounded-md bg-black/60 py-1 text-center text-[13px] text-slate-200">
              Next beam: <b className="text-white">{callName(aimed)}</b> in {Math.max(0, Math.ceil(beam.cooldownTimer))} s{power > 100 && <span className="text-[#ff9a8a]">, {power}% power</span>}
            </div>
          )}
        </div>
      )}
    </>
  );
};

interface CrewListProps {
  raid: BossRaidModeController;
  me: ShipEntity;
  onSelect: (id: string) => void;
  /** Without it there are only small frames to pick a target. */
  onTakeOver?: (id: string) => void;
}

/** The three ships of the crew. A click targets one for healing, "Fly" takes its controls. */
export const CrewList: React.FC<CrewListProps> = ({ raid, me, onSelect, onTakeOver }) => (
  <>
    {raid.getPartyShips().map((ship) => {
      const { icon: Icon, color } = lookOf(ship);
      const lost = ship.isDestroyed || ship.hull <= 0;
      const burning = !lost && raid.fire?.shipId === ship.id;
      const aimed = !lost && raid.targetedAttack.state === 'charging' && raid.beamTarget.id === ship.id;
      const share = ship.hull / ship.maxHull;
      return (
        <div key={ship.id} className={`pointer-events-auto flex min-w-0 items-center gap-1 rounded-lg border ${onTakeOver ? 'pr-1.5' : 'pr-1'} ${aimed ? 'border-red-400 bg-[#33120f]/90' : burning ? 'border-orange-400 bg-[#33200c]/90' : me.targetId === ship.id ? 'border-emerald-300 bg-[#0d3a33]/90' : 'border-transparent bg-[#071621]/80'}`}>
          <button onClick={() => !lost && ship !== me && onSelect(ship.id)} title={ship === me ? 'Your ship' : `Target the ${callName(ship)}`} className={`flex min-w-0 flex-1 items-center text-left ${onTakeOver ? 'gap-2 py-1.5 pl-2' : 'gap-1 py-1 pl-1'}`}>
            <ShieldArcs ship={ship} small className={`${onTakeOver ? 'h-10 w-10' : 'h-8 w-8'} shrink-0 ${lost ? 'opacity-30' : ''}`} />
            <span className="min-w-0 flex-1">
              <span className={`flex items-center font-semibold ${onTakeOver ? 'gap-1.5 text-[13px]' : 'text-[11px]'}`} style={{ color }}>
                {onTakeOver && <Icon size={13} className="shrink-0" />}
                <span className="truncate">{ship === me ? 'You' : callName(ship)}</span>
                {burning && <span className="ml-auto flex items-center gap-0.5 text-xs text-orange-300" title="On fire: hull repairs put it out"><Flame size={12} />{raid.fire!.repairsLeft}</span>}
                {onTakeOver && raid.bossShip.targetId === ship.id && !lost && !burning && <Eye size={13} className="ml-auto shrink-0 text-amber-300" aria-label="The Leviathan fires at this ship" />}
              </span>
              {lost ? <span className="text-xs text-red-300">Lost</span> : <Bar part={ship.hull} whole={ship.maxHull} color={share > 0.6 ? '#2f9a63' : share > 0.3 ? '#c98a2b' : '#d2564a'} high="h-2.5" />}
            </span>
          </button>
          {onTakeOver && ship !== me && !lost && (
            <button onClick={() => onTakeOver(ship.id)} title={`Fly the ${callName(ship)} yourself`} className="rounded-md bg-[#12384a] px-2 py-1.5 text-xs font-semibold text-white hover:bg-[#1b4f66]">Fly</button>
          )}
        </div>
      );
    })}
  </>
);
