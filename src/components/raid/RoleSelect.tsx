import React from 'react';
import { Difficulty, LEVELS, POWERS, Role, SHIPS, SIDES, FACE_NAME, FACES } from '../../game/hollowSun/raidData';
import type { RaidRecord } from '../../game/hollowSun/raidProgress';
import { useShipStages } from '../shipStages';
import { clock, POWER_ICONS, ROLE_ICONS } from './RaidHud';

const ROLES: Role[] = ['tank', 'healer', 'dps'];

interface RoleSelectProps {
  record: RaidRecord;
  /** Strength of gear from Haven Reach, 0.1 is +10%. */
  gear: number;
  /** Set while a raid is paused and can be returned to. */
  onClose?: () => void;
  onChange: (change: Partial<RaidRecord>) => void;
  onLaunch: () => void;
  onLeave: () => void;
  /** To the hunting grounds, where gear comes from. */
  onHunt: () => void;
}

export const RoleSelect: React.FC<RoleSelectProps> = ({ record, gear, onClose, onChange, onLaunch, onLeave, onHunt }) => {
  const stages = useShipStages(ROLES.map((role) => ({ model: SHIPS[role].model, faction: 'federation' })), ROLES.indexOf(record.role));
  const best = record.best[record.difficulty];

  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-[#0a0812]/95 text-slate-100">
      <div className="mx-auto flex min-h-full max-w-6xl flex-col justify-center gap-4 px-5 pt-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-2xl">
            <h1 className="text-3xl font-bold text-white">The Hollow Sun</h1>
            <p className="mt-1 text-slate-300">
              A raid for five ships. Caldrith swallowed a sun and hides behind four faces. Each face powers one attack: break it to stop the attack, then strike the open side.
            </p>
          </div>
          <div className="flex gap-2 text-sm">
            {onClose && <button onClick={onClose} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Back to the fight</button>}
            <button onClick={onHunt} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Hunt in Haven Reach</button>
            <button onClick={onLeave} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Other missions</button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4 [@media(max-height:790px)]:hidden">
          {SIDES.map((side) => {
            const power = POWERS[FACES[side]];
            const Icon = POWER_ICONS[FACES[side]];
            return (
              <div key={side} className="rounded-lg bg-white/5 px-3 py-2">
                <div className="flex items-center gap-1.5 font-semibold" style={{ color: power.color }}><Icon size={15} />{power.name}<span className="ml-auto text-xs font-normal text-slate-400">{FACE_NAME[side]} face</span></div>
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
                className={`flex flex-col rounded-2xl border text-left transition-colors ${on ? 'border-amber-300 bg-[#241b2c]' : 'border-slate-700 bg-[#120f1c] hover:border-slate-500'}`}
              >
                <div ref={(el) => { stages.current[i] = el; }} className="h-[clamp(7rem,17vh,11rem)] w-full overflow-hidden rounded-t-2xl bg-[radial-gradient(ellipse_at_center,#4a3320_0%,transparent_70%)]" />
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
                    {ship.abilities.map((ability) => <div key={ability.key}><span className="font-semibold text-white">{ability.key} {ability.name}.</span> {ability.hint}.</div>)}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="sticky bottom-0 -mx-5 flex flex-wrap items-center justify-between gap-4 bg-[#0a0812]/95 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Difficulty">
            {(Object.keys(LEVELS) as Difficulty[]).map((difficulty) => (
              <button key={difficulty} role="radio" aria-checked={difficulty === record.difficulty} onClick={() => onChange({ difficulty })}
                className={`rounded-lg border px-4 py-2 text-left text-sm ${difficulty === record.difficulty ? 'border-amber-300 bg-[#241b2c]' : 'border-slate-700 hover:border-slate-500'}`}>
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
