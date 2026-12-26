import React, { useState } from 'react';
import { PLAYABLE_SHIP_ARCHETYPES } from '../../game/ShipArchetypeDefinitions';
import { ZONE_SHIPS } from '../../game/zone/zoneData';
import type { ZoneProgress } from '../../game/zone/zoneProgress';
import { classOf } from '../../game/zone/zoneShips';
import { FullscreenButton } from '../FullscreenButton';
import { useShipStages } from '../shipStages';

interface ShipSelectProps {
  progress: ZoneProgress | null;
  /** Set when a hunt is already running and can be returned to. */
  onClose?: () => void;
  onLaunch: (classId: string) => void;
  onStartOver: () => void;
  onLeave: () => void;
  onRaid: () => void;
  onTest: () => void;
  onYard: () => void;
  onWar: () => void;
}

const KEYS: [string, string][] = [
  ['W A S D', 'fly'],
  ['Hold right mouse', 'turn to the mouse'],
  ['Tab', 'pick a target'],
  ['Space', 'fire what points at the enemy'],
  ['1 to 5', 'fire one weapon'],
  ['E', 'ship skill'],
  ['Q', 'special'],
  ['Arrow keys', 'that shield side takes from the others'],
  ['K', 'fly to the outpost, for repairs'],
  ['M', 'map'],
  ['I', 'inventory'],
  ['B', 'weapon shop'],
  ['U', 'engines and shields'],
  ['P', 'pause'],
];

export const ShipSelect: React.FC<ShipSelectProps> = ({ progress, onClose, onLaunch, onStartOver, onLeave, onRaid, onTest, onYard, onWar }) => {
  const [chosen, setChosen] = useState(progress?.classId ?? ZONE_SHIPS[0].classId);
  const [sure, setSure] = useState(false);
  const stages = useShipStages(
    ZONE_SHIPS.map((s) => {
      const { modelType, faction } = PLAYABLE_SHIP_ARCHETYPES[s.classId as keyof typeof PLAYABLE_SHIP_ARCHETYPES];
      return { model: modelType, faction };
    }),
    ZONE_SHIPS.findIndex((s) => s.classId === chosen)
  );
  const isNew = !progress || (progress.level === 1 && progress.kills === 0);
  const best = Math.max(...ZONE_SHIPS.map((s) => s.hull + 4 * s.shield));
  const fastest = Math.max(...ZONE_SHIPS.map((s) => classOf(s).maxSpeed));
  const strength: Record<string, number> = { vanguard_brawler: 0.75, vector_dragoon: 1, sanctuary_support: 0.6 };

  return (
    <div className="absolute inset-0 z-50 overflow-y-auto bg-[#06131d]/95 text-slate-100">
      <div className="mx-auto flex min-h-full max-w-6xl flex-col justify-center gap-5 px-5 py-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold text-white">Haven Reach</h1>
            <p className="mt-1 text-slate-300">
              {isNew
                ? 'Open hunting grounds around a small outpost. Pick a ship and go at your own pace.'
                : `Level ${progress.level}, ${progress.credits.toLocaleString()} credits, ${progress.kills} kills. Your level, weapons and parts work in every ship.`}
            </p>
          </div>
          <div className="flex gap-2 text-sm">
            {onClose && <button onClick={onClose} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Back to the hunt</button>}
            <button onClick={onRaid} className="rounded-lg border border-amber-300/60 px-4 py-2 text-amber-100 hover:bg-amber-300/10">To the raids</button>
            <button onClick={onWar} className="rounded-lg border border-rose-300/60 px-4 py-2 text-rose-100 hover:bg-rose-300/10">Glass Moons war</button>
            <button onClick={onYard} className="rounded-lg border border-cyan-300/60 px-4 py-2 text-cyan-100 hover:bg-cyan-300/10">Shipyard</button>
            <button onClick={onTest} className="rounded-lg border border-emerald-300/60 px-4 py-2 text-emerald-100 hover:bg-emerald-300/10">Combat test</button>
            <button onClick={onLeave} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Other missions</button>
            <FullscreenButton note="below" className="rounded-lg border border-slate-600 px-3 py-2 text-slate-200 hover:bg-slate-800" />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3" role="radiogroup" aria-label="Ship">
          {ZONE_SHIPS.map((ship, i) => {
            const on = ship.classId === chosen;
            const stats: [string, number][] = [
              ['Toughness', (ship.hull + 4 * ship.shield) / best], ['Speed', classOf(ship).maxSpeed / fastest], ['Damage', strength[ship.classId]],
            ];
            return (
              <button
                key={ship.classId}
                role="radio"
                aria-checked={on}
                onClick={() => setChosen(ship.classId)}
                onDoubleClick={() => onLaunch(ship.classId)}
                className={`flex flex-col rounded-2xl border text-left transition-colors ${on ? 'border-cyan-300 bg-[#0e2836]' : 'border-slate-700 bg-[#0a1b27] hover:border-slate-500'}`}
              >
                <div ref={(el) => { stages.current[i] = el; }} className="h-44 w-full overflow-hidden rounded-t-2xl bg-[radial-gradient(ellipse_at_center,#15394a_0%,transparent_70%)]" />
                <div className="flex flex-1 flex-col gap-3 p-4 pt-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xl font-bold text-white">{ship.title}</span>
                    <span className="text-sm text-cyan-200">{ship.role}</span>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-300">{ship.pitch}</p>
                  <div className="space-y-1.5">
                    {stats.map(([label, share]) => (
                      <div key={label} className="grid grid-cols-[5.5rem_1fr] items-center gap-2 text-xs text-slate-300">
                        {label}
                        <span className="h-1.5 rounded-full bg-slate-800"><span className="block h-full rounded-full bg-cyan-300" style={{ width: `${share * 100}%` }} /></span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-auto space-y-1 text-xs text-slate-300">
                    <div><span className="font-semibold text-white">E {ship.skill.name}.</span> {ship.skill.hint}.</div>
                    <div><span className="font-semibold text-white">Q {ship.special.name}.</span> {ship.special.hint}.</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
            {KEYS.map(([key, what]) => <span key={key}><kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-sans font-semibold text-white">{key}</kbd> {what}</span>)}
          </div>
          <div className="flex items-center gap-3">
            {!isNew && (
              <button
                onClick={() => (sure ? (setSure(false), onStartOver()) : setSure(true))}
                onBlur={() => setSure(false)}
                className={`rounded-lg px-3 py-2 text-sm ${sure ? 'bg-red-900/70 text-red-100' : 'text-slate-400 hover:text-slate-200'}`}
              >
                {sure ? 'Delete level, weapons and parts?' : 'Start over'}
              </button>
            )}
            <button onClick={() => onLaunch(chosen)} className="rounded-xl bg-cyan-300 px-8 py-3 text-lg font-bold text-slate-950 hover:bg-cyan-200">
              Launch {ZONE_SHIPS.find((s) => s.classId === chosen)!.title}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
