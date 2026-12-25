import React, { useState } from 'react';
import { LEVELS } from '../../game/raid/crewData';
import type { Crew, RaidBattle } from '../../game/raid/RaidBattle';
import { fitted, type Reward, rollRewards, takeReward } from '../../game/raid/raidRewards';
import { GEAR, RARITY } from '../../game/zone/zoneData';
import { clock, ROLE_ICONS } from './RaidHud';
import type { RaidKit } from './raidKit';

const title = ({ piece, module, credits }: Reward) => (piece ? GEAR[piece.slot].name : module?.name ?? `${credits} credits`);

interface RaidResultProps {
  raid: RaidBattle<any, any>;
  kit: RaidKit;
  /** The time is a new record. */
  fastest: boolean;
  onAgain: () => void;
  onRoles: () => void;
  onLeave: () => void;
}

export const RaidResult: React.FC<RaidResultProps> = ({ raid, kit, fastest, onAgain, onRoles, onLeave }) => {
  const won = raid.stage === 'won';
  const [rewards] = useState(() => (won ? rollRewards(raid.difficulty, kit.reward).map((reward) => ({ reward, now: fitted(reward.piece) })) : []));
  const [taken, setTaken] = useState<number | null>(null);
  const top = { dealt: Math.max(1, ...raid.crew.map((c) => c.tally.dealt)), healed: Math.max(1, ...raid.crew.map((c) => c.tally.healed)) };
  const row = (c: Crew) => {
    const Icon = ROLE_ICONS[c.kit.role];
    const cell = (value: number, most: number, color: string) => (
      <td className="relative w-32 px-2 py-1 text-right tabular-nums">
        <span className="absolute inset-y-1 left-0 rounded-sm opacity-45" style={{ width: `${(100 * value) / most}%`, background: color }} />
        <span className="relative">{Math.round(value).toLocaleString('en-US')}</span>
      </td>
    );
    return (
      <tr key={c.ship.id} className={c.human ? 'bg-white/10 font-semibold text-white' : 'text-slate-200'}>
        <td className="px-2 py-1"><span className="flex items-center gap-1.5"><Icon size={14} style={{ color: c.color }} />{c.ship.name}</span></td>
        {cell(c.tally.dealt, top.dealt, '#e0a24a')}
        {cell(c.tally.healed, top.healed, '#3fb98a')}
        <td className="px-2 py-1 text-right tabular-nums">{Math.round(c.tally.taken).toLocaleString('en-US')}</td>
        <td className="px-2 py-1 text-right tabular-nums">{c.tally.lost}</td>
      </tr>
    );
  };

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/35 p-4">
      <div className="w-full max-w-2xl space-y-4 rounded-2xl border border-slate-700 bg-[#0d0b16]/95 p-5 text-slate-100">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold" style={{ color: won ? '#ffd98a' : '#ff9a8a' }}>{won ? kit.won : 'The crew was lost'}</h2>
            <p className="text-sm text-slate-300">
              {won ? `${LEVELS[raid.difficulty].name}, ${clock(raid.elapsed)}${fastest ? ', your fastest yet' : ''}`
                : `${kit.boss} had ${((100 * raid.boss.hull) / raid.boss.maxHull).toFixed(0)}% of its hull left, in phase ${raid.phase + 1} of ${kit.phases}, after ${clock(raid.elapsed)}`}
            </p>
          </div>
          <div className="text-right text-xs text-slate-300">
            {kit.facts(raid).map((fact) => <div key={fact}>{fact}</div>)}
            {raid.player.kit.role === 'tank' && <div>Perfect braces: {raid.player.tally.perfect}</div>}
          </div>
        </div>

        <table className="w-full border-separate border-spacing-y-0.5 text-sm">
          <thead><tr className="text-xs text-slate-400"><th className="px-2 text-left font-normal">Ship</th><th className="px-2 text-right font-normal">Damage</th><th className="px-2 text-right font-normal">Healing</th><th className="px-2 text-right font-normal">Taken</th><th className="px-2 text-right font-normal">Lost</th></tr></thead>
          <tbody>{raid.crew.map(row)}</tbody>
        </table>

        {won && (
          <div>
            <div className="mb-1.5 text-sm font-semibold text-amber-200">{taken === null ? 'Choose one. You keep it for good.' : taken === 2 ? 'It waits for you in Haven Reach.' : `${title(rewards[taken].reward)} fitted.`}</div>
            <div className="grid grid-cols-3 gap-2">
              {rewards.map(({ reward, now }, i) => (
                <button key={i} disabled={taken !== null} onClick={() => { takeReward(reward); setTaken(i); }}
                  className={`rounded-xl border p-3 text-left ${taken === i ? 'border-amber-300 bg-[#3a2a12]' : taken !== null ? 'border-slate-800 opacity-40' : 'border-slate-600 bg-white/5 hover:border-amber-200'}`}>
                  <span className="block text-sm font-semibold" style={{ color: reward.piece ? RARITY[reward.piece.rarity].color : '#8fe9ff' }}>{title(reward)}</span>
                  {reward.piece && <span className="block text-sm text-white">+{Math.round(reward.piece.bonus * 100)}% {GEAR[reward.piece.slot].stat}, here and in Haven Reach</span>}
                  {reward.module && <span className="block text-sm text-white">{reward.module.gives}. {reward.module.costs}.</span>}
                  <span className="block text-xs text-slate-300">{reward.piece ? now && taken === null && `Now +${Math.round(now.bonus * 100)}%` : reward.module ? `For the ${reward.module.slot} slot in Haven Reach` : 'To spend in Haven Reach'}&nbsp;</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="rounded-lg bg-white/5 px-3 py-2 text-sm text-slate-200">{kit.lesson(raid)}</p>

        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={onLeave} className="rounded-lg px-4 py-2 text-sm text-slate-300 hover:text-white">Other missions</button>
          <button onClick={onRoles} className="rounded-lg border border-slate-600 px-4 py-2 text-sm hover:bg-slate-800">Change role or difficulty</button>
          <button onClick={onAgain} className="rounded-lg bg-amber-300 px-6 py-2 font-bold text-slate-950 hover:bg-amber-200">{won ? 'Fight again' : 'Try again'}</button>
        </div>
      </div>
    </div>
  );
};
