import React from 'react';
import { type CraftKind, FLEETS, isStation, SIDES_OF_WAR, type Side } from '../../game/war/warData';
import type { WarController } from '../../game/war/WarController';
import { minutes } from './WarHud';

export const WarResult: React.FC<{ war: WarController; onAgain: () => void; onSetup: () => void }> = ({ war, onAgain, onSetup }) => {
  const { won } = war.result!;
  const sum = (list: Partial<Record<CraftKind, number>>, stations: boolean) => Object.entries(list).reduce((n, [kind, count]) => n + (isStation(kind as CraftKind) === stations ? count! : 0), 0);
  const heroOf = (side: Side) => war.heroes.find((h) => h.side === side)!;
  const { works } = war.player;
  const n = (value: number) => Math.round(value).toLocaleString('en-US');
  const rows: [string, (side: Side) => string][] = [
    ['Hero', (s) => `${heroOf(s).setup.title}, level ${heroOf(s).level}`],
    ...(works ? [
      ['Crystal brought by the hero', (s) => (s === 'tide' ? n(works.brought) : '0')],
      ['Built by the hero', (s) => (s === 'tide' ? n(works.built) : '0')],
    ] as [string, (side: Side) => string][] : []),
    ...war.heroes.filter((h) => h.tricks).map((h) => [h.tricks!.tally()[0], (s) => (heroOf(s) === h ? n(h.tricks!.tally()[1]) : heroOf(s).tricks?.tally()[0] === h.tricks!.tally()[0] ? n(heroOf(s).tricks!.tally()[1]) : '')] as [string, (side: Side) => string]).filter(([name], i, all) => all.findIndex((r) => r[0] === name) === i),
    ...(war.heroes.some((h) => h.mended > 0) ? [['Repaired by the hero', (s) => n(heroOf(s).mended)] as [string, (side: Side) => string]] : []),
    ...(war.heroes.some((h) => h.air) ? [
      ['Squadrons launched', (s) => n(heroOf(s).air?.sorties ?? 0)],
      ['Aircraft lost', (s) => n(heroOf(s).air?.losses ?? 0)],
    ] as [string, (side: Side) => string][] : []),
    ['Destroyed by the hero', (s) => n(heroOf(s).kills)],
    ['Damage by the hero', (s) => n(heroOf(s).dealt)],
    ['Hero lost', (s) => `${heroOf(s).deaths} ${heroOf(s).deaths === 1 ? 'time' : 'times'}`],
    ['Ships lost', (s) => n(sum(war.commanders[s].lost, false))],
    ['Stations lost', (s) => n(sum(war.commanders[s].lost, true))],
    ['Crystal mined', (s) => n(war.commanders[s].mined)],
  ];
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/45 p-4">
      <div className="w-[34rem] rounded-2xl bg-[#071621]/95 p-6 text-slate-100">
        <h2 className={`text-3xl font-bold ${won ? 'text-emerald-300' : 'text-red-300'}`}>{won ? 'You won the war' : 'The war is lost'}</h2>
        <p className="mt-1 text-slate-300">{won ? `The command station of the ${FLEETS.cinder.name} fell` : 'Your command station fell'} after {minutes(war.result!.minutes * 60)}, on {war.level.name}.</p>
        <div className="mt-4 grid grid-cols-[1fr_auto_auto] items-baseline gap-x-6 gap-y-1.5 text-sm">
          <span />
          {SIDES_OF_WAR.map((s) => <b key={s} className="text-right" style={{ color: FLEETS[s].color }}>{s === 'tide' ? 'You' : 'Enemy'}</b>)}
          {rows.map(([name, value]) => (
            <React.Fragment key={name}>
              <span className="text-slate-300">{name}</span>
              {SIDES_OF_WAR.map((s) => <span key={s} className="text-right tabular-nums text-white">{value(s)}</span>)}
            </React.Fragment>
          ))}
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button onClick={onSetup} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Ship and difficulty</button>
          <button autoFocus onClick={onAgain} className="rounded-lg bg-cyan-300 px-6 py-2 font-bold text-slate-950 hover:bg-cyan-200">Play again</button>
        </div>
      </div>
    </div>
  );
};
