import React from 'react';
import { SpaceCombatEngine } from '../../game/spaceCombatEngine';
import type { Mission, PowerPreset, ShipEntity } from '../../types';
import { Bar, PANEL } from '../hudParts';
import { ShieldArcs, shieldColor } from '../ShieldArcs';

export type CameraMode = 'follow' | 'target' | 'isometric';
export const VIEWS: Record<CameraMode, string> = { follow: 'behind the ship', isometric: 'from above', target: 'towards the target' };
/** The first of the keys that set the power. The numbers before it fire single guns, as on every map. */
export const POWER_KEY = 6;
export const POWER: { preset: PowerPreset; name: string; hint: string }[] = [
  { preset: 'weapons', name: 'Weapons', hint: 'More damage' },
  { preset: 'engines', name: 'Engines', hint: 'Faster, and turns better' },
  { preset: 'shields', name: 'Shields', hint: 'Shields recover faster' },
  { preset: 'balanced', name: 'Balanced', hint: 'The same for all' },
];

export interface FleetHudProps {
  engine: SpaceCombatEngine;
  mission: Mission;
  target: ShipEntity | null;
  cameraMode: CameraMode;
  isMuted: boolean;
  onCamera: (mode: CameraMode) => void;
  onMute: () => void;
  onShips: () => void;
  onMissions: () => void;
  onRestart: () => void;
  onTakeOver: (id: string) => void;
  /** Between this display and the one for touch screens. */
  onLayout: () => void;
}

/** Messages without the hits, which the bars show already. */
export const news = (engine: SpaceCombatEngine) => engine.combatLogs.filter(({ type }) => type !== 'damage_shield' && type !== 'damage_hull');

export const Target: React.FC<{ target: ShipEntity; player: ShipEntity; note?: string; className?: string }> = ({ target, player, note, className = 'mx-auto w-80' }) => {
  const friend = target.team === player.team;
  const single = target.minionHealth;
  const facing = SpaceCombatEngine.calculateShieldArcHit(target.position, target.rotation.y, player.position);
  const arc = single ? { current: single.current_shield, max: single.max_shield } : target.shields[facing];
  const range = Math.hypot(target.position.x - player.position.x, target.position.z - player.position.z);
  return (
    <div className={`${PANEL} ${className} flex items-center gap-3 p-3`}>
      {!single && arc.max > 0 && <ShieldArcs ship={target} small className="h-14 w-14 shrink-0" marked={facing} />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span className="font-bold leading-tight" style={{ color: friend ? '#7fd4ff' : '#ff9a8a' }}>{target.name}{note && <span className="ml-2 text-sm font-normal text-slate-300">{note}</span>}</span>
          <span className="shrink-0 text-sm tabular-nums text-slate-200">{Math.round(range)} m</span>
        </div>
        <div className="mt-1.5 space-y-1">
          {arc.max > 0 && <Bar part={arc.current} whole={arc.max} color={shieldColor(arc.current / arc.max)} high="h-1.5" />}
          <Bar part={target.hull} whole={target.maxHull} color={friend ? '#3fb979' : '#d2564a'} label={`${Math.ceil(target.hull)} / ${target.maxHull}`} />
        </div>
      </div>
    </div>
  );
};

/** Both starbases of the siege, and the next wave. */
export const Starbases: React.FC<{ engine: SpaceCombatEngine; onSelect: (id: string) => void }> = ({ engine, onSelect }) => {
  const { alphaStarbase, betaStarbase, waveTimer } = engine.siegeController!;
  return (
    <div className={`${PANEL} space-y-1.5 px-3 py-2.5 text-xs`}>
      {[alphaStarbase, betaStarbase].map((base) => {
        const own = base.team === engine.player.team;
        return (
          <button key={base.id} onClick={() => onSelect(base.id)} className="pointer-events-auto block w-full text-left">
            <span className="mb-0.5 block">{own ? 'Your starbase' : 'Enemy starbase'}</span>
            <Bar part={base.hull} whole={base.maxHull} color={own ? '#3a8fc4' : '#d2564a'} high="h-2.5" />
          </button>
        );
      })}
      <div className="text-slate-300">Next wave in {Math.max(0, Math.ceil(waveTimer))} s</div>
    </div>
  );
};

/** The fighters of a carrier. */
export const Fighters: React.FC<{ ship: ShipEntity }> = ({ ship }) => {
  const drones = ship.hangarState?.drones ?? [];
  if (!drones.length) return null;
  return (
    <div className={`${PANEL} px-3 py-2.5 text-xs`}>
      <div className="mb-1.5 flex justify-between"><span className="font-semibold">Fighters</span><span className="text-slate-300">{drones.filter((d) => d.state === 'active').length} in space</span></div>
      <div className="grid grid-cols-6 gap-1">
        {drones.map((d, i) => (
          <span key={i} title={d.state === 'active' ? 'In space' : d.state === 'docked' ? 'Ready' : 'Being rebuilt'}
            className={`rounded py-1 text-center tabular-nums ${d.state === 'active' ? 'bg-emerald-700/80' : d.state === 'docked' ? 'bg-[#12384a]' : 'bg-black/50 text-amber-200'}`}>
            {d.state === 'rebuilding' ? Math.ceil(d.rebuildTimer ?? 0) : i + 1}
          </span>
        ))}
      </div>
    </div>
  );
};
