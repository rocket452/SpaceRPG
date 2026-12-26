import React, { useMemo } from 'react';
import type { SpaceCombatEngine } from '../game/spaceCombatEngine';
import { missileOf } from '../game/war/missiles';
import { guideOf } from './guideTexts';
import { ArcIcon } from './yard/Berth';

const Key: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color }) => (
  <kbd className={`inline-block min-w-[22px] rounded px-1.5 py-0.5 text-center font-sans text-xs font-bold ${color ? 'text-slate-950' : 'bg-[#1b4f66] text-white'}`} style={{ background: color }}>{children}</kbd>
);

/** Weapons, abilities and keys of the ship that the player flies, for the pause screen. */
export const ShipGuide: React.FC<{ engine: SpaceCombatEngine }> = ({ engine }) => {
  const missiles = !!missileOf(engine.player);
  const { name, role, about, guns, skills, keys } = useMemo(() => guideOf(engine), [engine]); // nothing changes while the game stands still
  return (
    <section aria-label="Ship guide" className="min-h-0 overflow-y-auto rounded-2xl border border-slate-600 bg-[#071621]/95 px-5 py-4 text-[13px] leading-snug text-slate-200">
      <h2 className="text-xl font-bold leading-tight text-white">{name}{role && <span className="ml-2 text-base font-semibold text-cyan-200">{role}</span>}</h2>
      <p className="mt-0.5 text-sm">{about}</p>
      <div className="mt-3 grid grid-cols-[2fr_3fr] gap-x-6 gap-y-3 max-sm:grid-cols-1">
        <div>
          <h3 className="mb-1.5 text-sm font-bold text-white">Weapons</h3>
          <ul className="space-y-1.5">
            {guns.map((gun) => (
              <li key={gun.key} className="flex items-center gap-2.5">
                {gun.key && <Key color={gun.color}>{gun.key}</Key>}
                <ArcIcon arc={gun.arc} color={gun.color} size={34} turn={gun.facing} both={gun.both} />
                <span className="min-w-0">
                  <b className="text-white">{gun.name}</b>
                  <span className="block text-slate-300">{gun.damage} damage every {gun.every} s{gun.range > 0 && `, ${gun.range} m`}</span>
                  {gun.note && <span className="block text-xs text-slate-300">{gun.note}</span>}
                </span>
              </li>
            ))}
          </ul>
          {guns.length > 1 && <p className="mt-2 text-xs text-slate-300">{missiles ? 'The line shows the way of your missiles, and the shield side that they will hit lights up. Turn the ship to bend it.' : 'The arcs around your ship have the same colors. A button lights up when an enemy is inside its arc.'}</p>}
        </div>
        <div>
          <h3 className="mb-1.5 text-sm font-bold text-white">Abilities</h3>
          <ul className="space-y-1.5">
            {skills.map((skill) => (
              <li key={skill.key + skill.name} className="grid grid-cols-[62px_1fr] gap-2">
                <span><Key>{skill.key}</Key></span>
                <span><b className="text-white">{skill.name}.</b> {skill.text}{/[.!]$/.test(skill.text) ? '' : '.'}{skill.later && <span className="text-amber-300"> {skill.later}.</span>}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-3.5 gap-y-1.5 border-t border-slate-700 pt-3 text-slate-300">
        {keys.map(([key, what]) => <span key={key}><Key>{key}</Key> {what}</span>)}
      </div>
    </section>
  );
};
