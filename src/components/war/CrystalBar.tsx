import React, { useState } from 'react';
import { ChevronDown, Gem } from 'lucide-react';
import type { Purse } from '../../game/war/Commander';
import type { WarController } from '../../game/war/WarController';
import { CRAFT, WAR } from '../../game/war/warData';
import { PANEL } from '../hudParts';

const nf = (n: number) => Math.floor(n).toLocaleString('en-US');
/** Seconds that a change stays in the bar. */
const FRESH = 3.5;

/** The crystal of the player's fleet: how much there is, what it is saved for, and what it was just spent on. */
export const CrystalBar: React.FC<{ war: WarController }> = ({ war }) => {
  const [open, setOpen] = useState(false);
  const { ledger, saving, purse, crystal, rate, research, kept } = war.commanders.tide;
  const latest = (from: Purse | 'hero') => [...ledger].reverse().find((e) => e.from === from && war.time - e.at < FRESH);
  const sign = (amount: number) => `${amount < 0 ? '\u2212' : '+'}${nf(Math.abs(amount))}`;
  const brought = latest('hero');

  const chip = (from: Purse, label: string) => {
    const now = latest(from);
    const next = saving[from];
    // An order of the player is paid from everything there is
    const have = next === kept ? crystal : purse[from];
    const box = 'relative h-6 min-w-0 flex-1 overflow-hidden rounded-md px-2 text-left text-xs leading-6 whitespace-nowrap';
    if (now) return <span key={now.id} className={`${box} font-bold ${now.amount < 0 ? 'bg-amber-300 text-slate-950' : 'bg-[#8ff7e0] text-slate-950'}`}>{sign(now.amount)} {now.what}</span>;
    if (typeof next === 'string') return <span className={`${box} bg-black/40 text-slate-400`} title={label}>{next}</span>;
    return (
      <span className={`${box} bg-black/40 text-slate-200`} title={`${label}: saving for ${next.what}`}>
        <i className="absolute inset-y-0 left-0 bg-[#1f6a72]" style={{ width: `${Math.min(100, (have / next.cost) * 100)}%` }} />
        <span className="relative flex justify-between gap-2"><span className="truncate">{next.what}</span><span className="tabular-nums text-slate-300">{nf(Math.min(have, next.cost))}/{next.cost}</span></span>
      </span>
    );
  };

  const works = [
    ...war.commanders.tide.jobs.filter((j) => !j.station).map((j) => ({ what: CRAFT[j.kind].name, part: 0 })), // the builder is on its way
    ...war.crafts.tide.flatMap((s) => {
      const { making, built, station, def } = s.craft!;
      return [...(making ? [{ what: CRAFT[making.kind].name, part: 1 - making.left / making.total }] : []), ...(station && built < 1 ? [{ what: def.name, part: built }] : [])];
    }),
    ...(research ? [{ what: `${research.what === 'guns' ? 'Guns' : 'Armour'} level ${war.commanders.tide[research.what] + 2}`, part: 1 - research.left / research.total }] : []),
  ];

  return (
    <div className="pointer-events-auto relative w-full">
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Crystal of your fleet" title="Crystal of your fleet. It pays for every station and ship. Click for the list."
        className="flex w-full items-center gap-2 rounded-md hover:brightness-125">
        <Gem size={15} className="shrink-0 text-[#8ff7e0]" />
        <span className="min-w-9 text-left text-base font-bold leading-6 tabular-nums text-white">{nf(crystal)}</span>
        <span className={`w-[88px] whitespace-nowrap text-left text-xs tabular-nums ${brought ? `font-bold ${brought.amount < 0 ? 'text-amber-300' : 'text-[#8ff7e0]'}` : 'text-slate-300'}`}>
          {brought ? `${sign(brought.amount)} ${brought.amount < 0 ? brought.what : 'from you'}` : `+${Math.round(rate / 5) * 5} a minute`}
        </span>
        {chip('base', 'For the base')}
        {chip('fleet', 'For the fleet')}
        <ChevronDown size={14} className={`shrink-0 text-slate-400 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className={`${PANEL} absolute left-0 right-0 top-9 z-10 grid grid-cols-2 gap-x-5 !bg-[#071621]/95 p-3 text-xs`}>
          <div>
            <div className="mb-1 font-semibold text-white">Used for</div>
            {[...ledger].reverse().map((e) => (
              <div key={e.id} className="flex gap-2 leading-5"><span className={`w-9 text-right font-semibold tabular-nums ${e.amount < 0 ? 'text-amber-300' : 'text-[#8ff7e0]'}`}>{sign(e.amount)}</span>
                <span className="truncate text-slate-200">{e.what}{e.from === 'hero' && e.amount < 0 ? ', yours' : ''}{e.where ? `, ${e.where}` : ''}</span></div>
            ))}
            {!ledger.length && <div className="text-slate-400">Nothing yet</div>}
          </div>
          <div>
            <div className="mb-1 font-semibold text-white">Being built</div>
            {works.map((w, i) => (
              <div key={i} className="flex items-center gap-2 leading-5"><span className="w-24 truncate text-slate-200">{w.what}</span><span className="h-1.5 flex-1 rounded bg-black/60"><i className="block h-full rounded bg-[#f2b632]" style={{ width: `${w.part * 100}%` }} /></span></div>
            ))}
            {!works.length && <div className="text-slate-400">Nothing right now</div>}
            <div className="mt-2 leading-snug text-slate-300">{nf(war.commanders.tide.mined)} came in so far. The command station makes {Math.round(WAR.trickle * 60)} a minute, miners bring the rest.</div>
          </div>
        </div>
      )}
    </div>
  );
};
