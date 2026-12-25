import React from 'react';
import type { Duel, Fighter } from '../../game/duel/Duel';
import { SKILLS, SkillId } from '../../game/duel/duelData';
import type { ShieldArcKey } from '../../types';
import { clock } from '../raid/RaidHud';

const SIDES: { key: ShieldArcKey; name: string; at: string }[] = [
  { key: 'front', name: 'Front', at: 'col-start-2 row-start-1' }, { key: 'port', name: 'Left', at: 'col-start-1 row-start-2' },
  { key: 'starboard', name: 'Right', at: 'col-start-3 row-start-2' }, { key: 'back', name: 'Back', at: 'col-start-2 row-start-3' },
];

/** How the damage was shared out between the four sides. */
const Taken: React.FC<{ fighter: Fighter; title: string }> = ({ fighter, title }) => {
  const { taken }: Fighter['tally'] = fighter.tally;
  const all = Object.values(taken).reduce((a, b) => a + b, 0) || 1;
  return (
    <div>
      <div className="mb-1.5 text-center text-xs text-slate-300">{title}</div>
      <div className="mx-auto grid w-[168px] grid-cols-3 grid-rows-3 gap-1">
        {SIDES.map(({ key, name, at }) => (
          <div key={key} className={`${at} rounded-md py-1 text-center text-xs text-white`} style={{ background: `rgba(210, 86, 74, ${0.12 + (0.88 * taken[key]) / all})` }}>
            {name}<b className="block tabular-nums">{Math.round((100 * taken[key]) / all)}%</b>
          </div>
        ))}
      </div>
    </div>
  );
};

interface DuelResultProps { duel: Duel; onAgain: () => void; onWeapons: () => void; onMissions: () => void; onNext: (skill: SkillId) => void }

/** Who won and why, so that the next fight can go better. */
export const DuelResult: React.FC<DuelResultProps> = ({ duel, onAgain, onWeapons, onMissions, onNext }) => {
  const { me, foe, time, skill } = duel;
  const won = duel.result === 'won';
  const levels = Object.keys(SKILLS) as SkillId[];
  const next = won ? levels[levels.indexOf(skill) + 1] : undefined;
  const reach = (f: Fighter) => `${Math.round((100 * f.tally.reach) / Math.max(1, time))}%`;
  const torpedoes = ({ tally }: Fighter) => `${tally.struck} of ${tally.fired}`;
  const rows = [
    ['Guns could reach', reach(me), reach(foe)],
    ['Damage done', Math.round(me.tally.dealt), Math.round(foe.tally.dealt)],
    ['Torpedoes on bare hull', torpedoes(me), torpedoes(foe)],
    ['Hull left', `${Math.ceil((100 * me.ship.hull) / me.ship.maxHull)}%`, `${Math.ceil((100 * foe.ship.hull) / foe.ship.maxHull)}%`],
  ];
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/35 p-4">
      <div className="my-auto w-full max-w-2xl space-y-4 rounded-2xl border border-slate-700 bg-[#071621]/95 p-5 text-slate-100">
        <div>
          <h2 className="text-2xl font-bold" style={{ color: won ? '#ffd98a' : '#ff9a8a' }}>{won ? 'Victory' : 'Your ship was lost'}</h2>
          <p className="mt-0.5 text-sm text-slate-300">{me.loadout.name} against {foe.loadout.name}, {SKILLS[skill].name.toLowerCase()} captain, {clock(time)}</p>
        </div>
        <ul className="space-y-1 text-sm">{duel.review().map((line) => <li key={line} className="border-l-2 border-amber-300/60 pl-2.5">{line}</li>)}</ul>
        <div className="grid grid-cols-2 gap-3"><Taken fighter={me} title="Damage you took" /><Taken fighter={foe} title="Damage they took" /></div>
        <table className="w-full text-sm">
          <thead><tr className="text-xs text-slate-300"><th /><th className="w-24 pb-1 text-right font-normal">You</th><th className="w-24 pb-1 text-right font-normal">Enemy</th></tr></thead>
          <tbody>{rows.map(([name, mine, theirs]) => <tr key={name} className="border-t border-white/10"><td className="py-1 text-slate-300">{name}</td><td className="text-right tabular-nums">{mine}</td><td className="text-right tabular-nums">{theirs}</td></tr>)}</tbody>
        </table>
        <div className="flex flex-wrap justify-end gap-2">
          <button onClick={onMissions} className="mr-auto rounded-lg py-2 text-sm text-slate-300 hover:text-white">Other missions</button>
          <button onClick={onWeapons} className="rounded-lg border border-slate-600 px-4 py-2 text-sm hover:bg-slate-800">Change weapons</button>
          {next && <button onClick={() => onNext(next)} className="rounded-lg border border-slate-600 px-4 py-2 text-sm hover:bg-slate-800">Next captain: {SKILLS[next].name}</button>}
          <button onClick={onAgain} className="rounded-lg bg-amber-300 px-6 py-2 font-bold text-slate-950 hover:bg-amber-200">{won ? 'Fight again' : 'Rematch'}</button>
        </div>
      </div>
    </div>
  );
};
