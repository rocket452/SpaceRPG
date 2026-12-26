import React from 'react';
import { type CraftKind, FLEETS, isStation, SIDES_OF_WAR, type Side } from '../../game/war/warData';
import type { WarController } from '../../game/war/WarController';
import { minutes } from './WarHud';

export const WarResult: React.FC<{ war: WarController; onAgain: () => void; onSetup: () => void }> = ({ war, onAgain, onSetup }) => {
  const { won } = war.result!;
  const sum = (list: Partial<Record<CraftKind, number>>, stations: boolean) => Object.entries(list).reduce((n, [kind, count]) => n + (isStation(kind as CraftKind) === stations ? count! : 0), 0);
  const { works } = war.player;
  const n = (value: number) => Math.round(value).toLocaleString('en-US');
  type Row = [string, (side: Side) => string];
  type Pilot = typeof war.player;
  const pilots = (s: Side) => s === 'tide' ? [war.player] : war.rivals;
  const row = (label: string, read: (hero: Pilot) => string): Row =>
    [label, side => pilots(side).map(read).join(' / ')];
  const rows: Row[] = [
    row('Hero', h => h.setup.title),
    row('Level', h => n(h.level)),
  ];
  if (works) rows.push(
    ['Crystal brought by the hero', s => s === 'tide' ? n(works.brought) : '0'],
    ['Built by the hero', s => s === 'tide' ? n(works.built) : '0'],
  );
  const tricks = new Set([war.player, ...war.rivals].flatMap(h => h.tricks ? [h.tricks.tally()[0]] : []));
  for (const label of tricks) {
    rows.push(row(label, h => h.tricks?.tally()[0] === label ? n(h.tricks.tally()[1]) : '–'));
  }
  if (war.heroes.some(h => h.mended > 0)) rows.push(row('Repaired by the hero', h => n(h.mended)));
  if (war.heroes.some(h => h.air)) rows.push(
    row('Squadrons launched', h => n(h.air?.sorties ?? 0)),
    row('Drone damage', h => n(h.air?.damage ?? 0)),
    row('Drones lost', h => n(h.air?.losses ?? 0)),
  );
  rows.push(
    row('Destroyed by the hero', h => n(h.kills)),
    row('Damage by the hero', h => n(h.dealt)),
    row('Hero deaths', h => n(h.deaths)),
    ['Ships lost', (s) => n(sum(war.commanders[s].lost, false))],
    ['Stations lost', (s) => n(sum(war.commanders[s].lost, true))],
    ['Crystal mined', (s) => n(war.commanders[s].mined)],
  );
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/45 p-4">
      <div className="my-auto w-[38rem] rounded-2xl bg-[#071621]/95 p-6 text-slate-100">
        <h2 className={`text-3xl font-bold ${won ? 'text-emerald-300' : 'text-red-300'}`}>{won ? 'You won the war' : 'The war is lost'}</h2>
        <p className="mt-1 text-slate-300">{won ? `The command station of the ${FLEETS.cinder.name} fell` : 'Your command station fell'} after {minutes(war.result!.minutes * 60)}, on {war.level.name}.</p>
        <div className="mt-4 grid grid-cols-[1fr_auto_auto] items-baseline gap-x-6 gap-y-1.5 text-sm">
          <span />
          {SIDES_OF_WAR.map((s) => <b key={s} className="text-right" style={{ color: FLEETS[s].color }}>{s === 'tide' ? 'You' : war.twinFangs ? 'CPU 1 / CPU 2' : 'Enemy'}</b>)}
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
