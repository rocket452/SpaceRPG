import React from 'react';
import { Difficulty, LEVELS, Role, SHIPS } from '../../game/raid/crewData';
import type { RaidRecord } from '../../game/raid/raidProgress';
import { FullscreenButton } from '../FullscreenButton';
import { useShipStages } from '../shipStages';
import { clock, ROLE_ICONS } from './RaidHud';
import type { RaidKit } from './raidKit';

const ROLES: Role[] = ['tank', 'healer', 'dps'];

interface RoleSelectProps {
  kit: RaidKit;
  raids: RaidKit[];
  record: RaidRecord;
  /** Strength of gear from Haven Reach, 0.1 is +10%. */
  gear: number;
  /** Set while a raid is paused and can be returned to. */
  onClose?: () => void;
  onChange: (change: Partial<RaidRecord>) => void;
  onLaunch: () => void;
  onLeave: () => void;
  onRaid: (id: RaidKit['id']) => void;
  /** To the hunting grounds, where gear comes from. */
  onHunt: () => void;
}

export const RoleSelect: React.FC<RoleSelectProps> = ({ kit, raids, record, gear, onClose, onChange, onLaunch, onLeave, onRaid, onHunt }) => {
  const stages = useShipStages(ROLES.map((role) => ({ model: SHIPS[role].model, faction: 'federation' })), ROLES.indexOf(record.role));
  const best = record.best[record.difficulty];
  const { look, Rule } = kit;

  return (
    <div className="absolute inset-0 z-50 overflow-y-auto text-slate-100" style={{ background: `${look.back}f2` }}>
      <div className="mx-auto flex min-h-full max-w-6xl flex-col justify-center gap-4 px-5 pt-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-2xl">
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
              <h1 className="text-3xl font-bold text-white">{kit.title}</h1>
              {raids.filter((other) => other !== kit).map((other) => (
                <button key={other.id} onClick={() => onRaid(other.id)} className="text-lg font-semibold text-slate-400 underline decoration-slate-600 underline-offset-4 hover:text-white">{other.title}</button>
              ))}
            </div>
            <p className="mt-1 text-slate-300">{kit.intro}</p>
          </div>
          <div className="flex gap-2 text-sm">
            {onClose && <button onClick={onClose} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Back to the fight</button>}
            <button onClick={onHunt} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Hunt in Haven Reach</button>
            <button onClick={onLeave} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Other missions</button>
            <FullscreenButton note="below" className="rounded-lg border border-slate-600 px-3 py-2 text-slate-200 hover:bg-slate-800" />
          </div>
        </div>

        {Rule && <Rule />}
        <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4 [@media(max-height:790px)]:hidden">
          {kit.cards.map(({ power: id, note }) => {
            const power = kit.powers[id];
            const Icon = kit.icons[id];
            return (
              <div key={id} className="rounded-lg bg-white/5 px-3 py-2">
                <div className="flex items-center gap-1.5 font-semibold" style={{ color: power.color }}><Icon size={15} />{power.name}<span className="ml-auto text-xs font-normal text-slate-400">{note}</span></div>
                <div className="mt-0.5 text-xs leading-snug text-slate-300">{power.about}</div>
              </div>
            );
          })}
        </div>

        <div className="grid gap-4 md:grid-cols-3" role="radiogroup" aria-label="Role">
          {ROLES.map((role, i) => {
            const ship = SHIPS[role];
            const on = role === record.role;
            const Icon = ROLE_ICONS[role];
            const stats: [string, number][] = [['Toughness', ship.stats.toughness], ['Speed', ship.stats.speed], ['Damage', ship.stats.damage], ['Support', ship.stats.support]];
            return (
              <button
                key={role}
                role="radio"
                aria-checked={on}
                onClick={() => onChange({ role })}
                onDoubleClick={onLaunch}
                className={`flex flex-col rounded-2xl border text-left transition-colors ${on ? 'border-amber-300' : 'border-slate-700 hover:border-slate-500'}`}
                style={{ background: on ? look.chosen : look.card }}
              >
                <div ref={(el) => { stages.current[i] = el; }} className="h-[clamp(7rem,17vh,11rem)] w-full overflow-hidden rounded-t-2xl [@media(max-height:790px)]:h-[4.75rem]" style={{ background: `radial-gradient(ellipse at center, ${look.glow} 0%, transparent 70%)` }} />
                <div className="flex flex-1 flex-col gap-2.5 p-4 pt-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xl font-bold text-white">{ship.name}</span>
                    <span className="flex items-center gap-1.5 text-sm text-amber-200"><Icon size={15} />{ship.roleName}</span>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-300">{ship.pitch}</p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                    {stats.map(([label, share]) => (
                      <div key={label} className="grid grid-cols-[4.6rem_1fr] items-center gap-2 text-xs text-slate-300">
                        {label}
                        <span className="h-1.5 rounded-full bg-slate-800"><span className="block h-full rounded-full bg-amber-300" style={{ width: `${share * 100}%` }} /></span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-auto space-y-1 text-xs text-slate-300">
                    <div><span className="font-semibold text-white">Space Fire.</span> Guns every {ship.guns.every} s.</div>
                    {ship.abilities.map((ability) => <div key={ability.key}><span className="font-semibold text-white">{ability.key} {ability.name}.</span> {ability.hint}.</div>)}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="sticky bottom-0 -mx-5 flex flex-wrap items-center justify-between gap-4 px-5 py-3" style={{ background: `${look.back}f2` }}>
          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Difficulty">
            {(Object.keys(LEVELS) as Difficulty[]).map((difficulty) => (
              <button key={difficulty} role="radio" aria-checked={difficulty === record.difficulty} onClick={() => onChange({ difficulty })}
                className={`rounded-lg border px-4 py-2 text-left text-sm ${difficulty === record.difficulty ? 'border-amber-300' : 'border-slate-700 hover:border-slate-500'}`}
                style={difficulty === record.difficulty ? { background: look.chosen } : undefined}>
                <span className="block font-semibold text-white">{LEVELS[difficulty].name}</span>
                <span className="text-xs text-slate-300">{LEVELS[difficulty].text}</span>
              </button>
            ))}
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right text-xs text-slate-300">
              {best !== undefined && <div>Your best: <b className="text-white">{clock(best)}</b></div>}
              {gear > 0 && <div>Your Haven Reach gear counts here: <b className="text-white">+{Math.round(gear * 100)}%</b></div>}
              <div>The other four ships are flown by the computer</div>
            </div>
            <button onClick={onLaunch} className="rounded-xl bg-amber-300 px-8 py-3 text-lg font-bold text-slate-950 hover:bg-amber-200">
              Launch {SHIPS[record.role].name}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
