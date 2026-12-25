import React from 'react';
import type { LucideIcon } from 'lucide-react';
import type { RaidBattle } from '../../game/raid/RaidBattle';
import { PANEL, percent } from '../hudParts';

/** Something that the boss is about to do, or does. */
export const CastBar: React.FC<React.PropsWithChildren<{ icon: LucideIcon; name: string; color: string; part: number }>> = ({ icon: Icon, name, color, part, children }) => (
  <div className="relative h-6 overflow-hidden rounded-md bg-black/70">
    <div className="h-full opacity-75" style={{ width: percent(part, 1), background: color }} />
    <span className="absolute inset-0 flex items-center gap-2 px-2.5 text-[13px] font-bold text-white [text-shadow:0_1px_3px_#000]">
      <Icon size={14} />{name}
      {children}
    </span>
  </div>
);

interface BossPanelProps {
  raid: RaidBattle<any, any>;
  name: string;
  nameColor: string;
  /** Shares of the hull at which a phase ends. */
  gates: number[];
  gateHint: string;
  /** CSS background of the hull bar. */
  bar: string;
  /** Attacks, under the panel. */
  below: React.ReactNode;
}

/** Name and hull of the boss, with room for its sides. */
export const BossPanel: React.FC<React.PropsWithChildren<BossPanelProps>> = ({ raid, name, nameColor, gates, gateHint, bar, below, children }) => {
  const { boss } = raid;
  const safe = raid.stage === 'special';
  return (
    <>
      <div className={`${PANEL} px-3 pb-2.5 pt-2`}>
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-bold" style={{ color: nameColor }}>{name}</span>
          <span className="tabular-nums text-slate-200">{safe ? 'Cannot be hurt' : `${Math.max(0, (100 * boss.hull) / boss.maxHull).toFixed(1)}%`}</span>
        </div>
        <div className="relative mt-1 h-4 overflow-hidden rounded bg-black/60">
          <div className="h-full" style={{ width: percent(boss.hull, boss.maxHull), background: safe ? '#7d7690' : bar }} />
          {gates.map((gate) => <i key={gate} className="absolute inset-y-0 w-0.5 bg-white/70" style={{ left: `${gate * 100}%` }} title={gateHint} />)}
        </div>
        {children}
      </div>
      <div className="mx-auto mt-1.5 max-w-[420px] space-y-1">
        {below}
        {raid.stagger > 0 && <div className="rounded-md bg-[#4a3a12]/90 py-1 text-center text-sm font-bold text-amber-200">Stunned</div>}
      </div>
    </>
  );
};
