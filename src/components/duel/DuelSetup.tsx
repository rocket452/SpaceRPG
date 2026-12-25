import React from 'react';
import { Crosshair, RotateCw, ShieldHalf } from 'lucide-react';
import { CRUISER, Loadout, LOADOUTS, LoadoutId, SKILLS, SkillId } from '../../game/duel/duelData';
import { FullscreenButton } from '../FullscreenButton';
import { shipOutline } from '../shipOutlines';
import type { DuelRecord } from './duelRecord';

const RULES = [
  { icon: ShieldHalf, title: 'Four shield sides', text: 'Each side has its own strength. Turn a worn side away before it is gone.' },
  { icon: RotateCw, title: 'Arrow keys recharge', text: 'Pick the side that recharges. It hardly works while that side is being hit.' },
  { icon: Crosshair, title: 'Torpedoes finish', text: 'Weak against shields, brutal on a bare hull. Keep them for an open side.' },
];

const SCALE = 92 / 85; // the longest range fills the picture
const point = (angle: number, r: number) => `${(-Math.sin(angle) * r).toFixed(1)} ${(-Math.cos(angle) * r).toFixed(1)}`;
const sector = (facing: number, degrees: number, r: number) => {
  const half = (degrees * Math.PI) / 360;
  return `M 0 0 L ${point(facing - half, r)} A ${r} ${r} 0 ${degrees > 180 ? 1 : 0} 0 ${point(facing + half, r)} Z`;
};

/** Where every weapon reaches, seen from above with the nose up. */
const Arcs: React.FC<{ loadout: Loadout }> = ({ loadout }) => {
  const hull = shipOutline(CRUISER.modelType);
  const label = loadout.weapons.map((w) => `${w.name}: ${w.arcAngleDegrees}° to the ${w.localFacingAngle ? 'back' : 'front'}, ${w.range} m`).join('. ');
  return (
    <svg viewBox="-100 -100 200 200" className="mx-auto h-full" role="img" aria-label={label}>
      <circle r={92} fill="none" stroke="#ffffff18" />
      {loadout.weapons.map((w) => (w.isTorpedo
        ? <path key={w.id} d={sector(w.localFacingAngle!, w.arcAngleDegrees!, w.range * SCALE - 2)} fill="none" stroke={w.color} strokeWidth={1.4} strokeDasharray="4 4" opacity={0.85} />
        : <path key={w.id} d={sector(w.localFacingAngle!, w.arcAngleDegrees!, w.range * SCALE)} fill={w.color} fillOpacity={w.isPulse ? 0.36 : 0.2} stroke={w.color} strokeOpacity={0.55} strokeWidth={0.8} />))}
      <g transform="scale(4.4)" fill="#12384a" stroke="#dff3fb" strokeWidth={0.3} strokeLinejoin="round">
        {[1, -1].map((side) => (
          <g key={side} transform={`scale(${side} 1)`}>
            <polygon points={hull.wing} />
            <rect x={hull.pod.x - hull.pod.r} y={hull.pod.front} width={hull.pod.r * 2} height={hull.pod.length} rx={0.2} />
          </g>
        ))}
        <path d={hull.hull} fillRule="evenodd" />
      </g>
    </svg>
  );
};

interface DuelSetupProps {
  record: DuelRecord;
  onChange: (change: Partial<DuelRecord>) => void;
  onStart: () => void;
  onMissions: () => void;
  /** Set while a duel is paused and can be returned to. */
  onClose?: () => void;
}

/** Choice of weapons and of the enemy captain. */
export const DuelSetup: React.FC<DuelSetupProps> = ({ record, onChange, onStart, onMissions, onClose }) => (
  <div className="absolute inset-0 z-40 overflow-y-auto bg-[#06131d]/95 text-slate-100">
    <div className="mx-auto flex min-h-full max-w-5xl flex-col justify-center gap-4 px-5 pt-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-bold text-white">Cruiser Duel</h1>
          <p className="mt-1 text-slate-300">One cruiser against an equal one. Weapons only reach part of the way round, so where you point the ship decides the fight.</p>
        </div>
        <div className="flex gap-2 text-sm">
          {onClose && <button onClick={onClose} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Back to the fight</button>}
          <button onClick={onMissions} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Other missions</button>
          <FullscreenButton note="below" className="rounded-lg border border-slate-600 px-3 py-2 text-slate-200 hover:bg-slate-800" />
        </div>
      </div>

      <div className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-3">
        {RULES.map(({ icon: Icon, title, text }) => (
          <div key={title} className="flex gap-2.5"><Icon size={20} className="mt-0.5 shrink-0 text-cyan-300" /><p className="leading-snug text-slate-300"><b className="text-white">{title}.</b> {text}</p></div>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2" role="radiogroup" aria-label="Weapons">
        {(Object.keys(LOADOUTS) as LoadoutId[]).map((id) => {
          const loadout = LOADOUTS[id];
          const on = id === record.loadout;
          return (
            <button key={id} role="radio" aria-checked={on} onClick={() => onChange({ loadout: id })} onDoubleClick={onStart}
              className={`flex items-center gap-4 rounded-2xl border p-4 text-left transition-colors max-sm:flex-col ${on ? 'border-cyan-300 bg-[#0e2836]' : 'border-slate-700 bg-[#0a1b27] hover:border-slate-500'}`}>
              <div className="h-[clamp(9rem,27vh,13rem)] shrink-0"><Arcs loadout={loadout} /></div>
              <div className="min-w-0 space-y-2">
                <div className="text-xl font-bold text-white">{loadout.name}</div>
                <p className="text-sm leading-relaxed text-slate-300">{loadout.pitch}</p>
                <ul className="space-y-1 text-sm text-slate-200">{loadout.tips.map((tip) => <li key={tip} className="border-l-2 border-cyan-300/50 pl-2.5">{tip}</li>)}</ul>
              </div>
            </button>
          );
        })}
      </div>
      <p className="-mt-1 text-xs text-slate-400">Blue: beams. Orange: cannons. Yellow line: torpedo. Space fires every beam and cannon that points at the enemy, E the torpedo. You do not know what the enemy brings until you meet.</p>

      <div className="sticky bottom-0 -mx-5 flex flex-wrap items-center justify-between gap-4 bg-[#06131d]/95 px-5 py-3">
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Enemy captain">
          <span className="mr-1 text-sm text-slate-300">Enemy captain</span>
          {(Object.keys(SKILLS) as SkillId[]).map((id) => {
            const on = id === record.skill;
            return (
              <button key={id} role="radio" aria-checked={on} onClick={() => onChange({ skill: id })}
                className={`rounded-lg border px-4 py-2 text-left text-sm ${on ? 'border-cyan-300 bg-[#0e2836]' : 'border-slate-700 hover:border-slate-500'}`}>
                <span className="block font-semibold text-white">{SKILLS[id].name}{record.won[id] ? <span className="ml-2 font-normal text-amber-200">{record.won[id]} won</span> : null}</span>
                <span className="text-xs text-slate-300">{SKILLS[id].text}</span>
              </button>
            );
          })}
        </div>
        <button onClick={onStart} className="rounded-xl bg-cyan-300 px-8 py-3 text-lg font-bold text-slate-950 hover:bg-cyan-200">Start</button>
      </div>
    </div>
  </div>
);
