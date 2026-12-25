import React, { useState } from 'react';
import { MISSIONS } from '../game/shipPresets';
import type { RaidRole } from '../game/BossRaidModeController';
import type { Mission } from '../types';

interface MissionSelectModalProps {
  currentMission: Mission;
  selectedRaidRole?: RaidRole;
  onStart: (mission: Mission, role: RaidRole) => void;
  onClose: () => void;
}

const ROLES: { id: RaidRole; name: string; ship: string }[] = [
  { id: 'tank', name: 'Tank', ship: 'Vanguard' },
  { id: 'dps', name: 'Damage', ship: 'Dragoon' },
  { id: 'support', name: 'Healer', ship: 'Sanctuary' },
];
const LEVEL: Record<string, string> = { Cadet: 'Easy', Commander: 'Medium', Admiral: 'Hard' };

/** The list of all missions, over the whole screen. */
export const MissionSelectModal: React.FC<MissionSelectModalProps> = ({ currentMission, selectedRaidRole = 'tank', onStart, onClose }) => {
  const [chosen, setChosen] = useState(currentMission.id);
  const [role, setRole] = useState(selectedRaidRole);
  const mission = MISSIONS.find((m) => m.id === chosen)!;
  const start = (m: Mission) => { onClose(); onStart(m, role); };

  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-[#06131d]/95 text-slate-100">
      <div className="mx-auto max-w-6xl px-5 pt-6">
        <div className="flex items-end justify-between gap-3">
          <h1 className="text-3xl font-bold text-white">Missions</h1>
          <button onClick={onClose} className="rounded-lg border border-slate-600 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800">Back</button>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-2" role="radiogroup" aria-label="Mission">
          {MISSIONS.map((m) => {
            const on = m.id === chosen;
            return (
              <div key={m.id} className={`flex flex-col rounded-2xl border transition-colors ${on ? 'border-cyan-300 bg-[#0e2836]' : 'border-slate-700 bg-[#0a1b27] hover:border-slate-500'}`}>
                <button role="radio" aria-checked={on} onClick={() => setChosen(m.id)} onDoubleClick={() => start(m)} className="flex flex-1 flex-col justify-start p-4 text-left">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-lg font-bold text-white">{m.title}</span>
                    <span className="shrink-0 text-sm text-cyan-200">{LEVEL[m.difficulty] ?? m.difficulty}</span>
                  </span>
                  <span className="mt-1.5 block text-sm leading-relaxed text-slate-300">{m.description}</span>
                  {on && <span className="mt-3 block space-y-1 text-sm text-slate-200">{m.objectives.map((o) => <span key={o} className="block border-l-2 border-cyan-300/50 pl-2.5">{o}</span>)}</span>}
                </button>
                {on && m.isBossRaidMode && (
                  <div className="grid grid-cols-3 gap-2 px-4 pb-4" role="radiogroup" aria-label="Your ship">
                    {ROLES.map(({ id, name, ship }) => (
                      <button key={id} role="radio" aria-checked={role === id} onClick={() => setRole(id)}
                        className={`rounded-lg py-2 text-sm font-semibold ${role === id ? 'bg-cyan-300 text-slate-950' : 'bg-[#12384a] text-white hover:bg-[#1b4f66]'}`}>
                        {ship}<span className={`block text-xs font-normal ${role === id ? 'text-slate-800' : 'text-slate-300'}`}>{name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="sticky bottom-0 mt-4 bg-gradient-to-t from-[#06131d] from-70% pb-5 pt-6">
        <div className="mx-auto flex max-w-6xl justify-end px-5">
          <button onClick={() => start(mission)} className="rounded-xl bg-cyan-300 px-8 py-3 text-lg font-bold text-slate-950 hover:bg-cyan-200">Start</button>
        </div>
      </div>
    </div>
  );
};
