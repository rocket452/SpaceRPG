import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { soundManager } from '../../audio/soundManager';
import { HuntingZoneController } from '../../game/zone/HuntingZoneController';
import { type Build, loadBuilds } from '../../game/zone/shipyard';
import { MODULES, shortName, SLOTS } from '../../game/zone/modules';
import { LINEUPS, Trial, TRIAL } from '../../game/zone/trial';
import { ZONE_SHIPS, zoneShipFor } from '../../game/zone/zoneData';
import { loadProgress, newProgress } from '../../game/zone/zoneProgress';
import type { Mission } from '../../types';
import { PANEL } from '../hudParts';
import { MissionSelectModal } from '../MissionSelectModal';
import { ThreeCanvas } from '../ThreeCanvas';
import { PAD } from '../useGamepad';
import { SLOT_NAMES } from './Modules';
import { useZoneControls } from './useZoneControls';
import { ZoneHud } from './ZoneHud';

interface CombatTestProps {
  mission: Mission;
  onSelectMission: (mission: Mission) => void;
  /** A test flight from the shipyard: the ships there, the one to start with, and the way back. */
  builds?: Build[];
  start?: Build;
  onBack?: () => void;
}

/** Keys that work a list while it is chosen. All others go to the ship. */
const LIST_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Tab', 'Escape', 'Home', 'End'];

const Choice: React.FC<{ label: string; value: string; options?: [string, string][]; groups?: [string, [string, string][]][]; onChange: (value: string) => void }> = ({ label, value, options = [], groups = [], onChange }) => (
  <label className="block text-xs text-slate-300">
    {label}
    <select
      value={value}
      // The keys belong to the ship again as soon as something was chosen
      onChange={(e) => { onChange(e.target.value); e.target.blur(); }}
      onKeyDown={(e) => (LIST_KEYS.includes(e.key) ? e.stopPropagation() : e.currentTarget.blur())}
      className="mt-0.5 block w-full rounded-lg border border-slate-600 bg-[#0a1d2a] px-2 py-1.5 text-sm font-semibold text-white hover:border-slate-400"
    >
      {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      {groups.map(([title, list]) => <optgroup key={title} label={title}>{list.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</optgroup>)}
    </select>
  </label>
);

/** An arena for trying out fights: any ship against any number of enemies, started again with one key. */
export const CombatTest: React.FC<CombatTestProps> = ({ mission, onSelectMission, builds: given, start, onBack }) => {
  const [builds] = useState(() => given ?? loadBuilds());
  const [trial, setTrial] = useState<Trial>({ classId: start?.classId ?? ZONE_SHIPS[0].classId, build: start, fit: {}, lineup: start ? 'hauler' : 'skiff', count: 1 });
  const [round, setRound] = useState(0);
  const [showMissions, setShowMissions] = useState(false);
  const [isMuted, setIsMuted] = useState(soundManager.getMuted());
  const [, redraw] = useState(0);
  // Every choice and every reset is a new fight
  const hunt = useMemo(() => {
    // At level 1, but with the weapons that the player mounted in Haven Reach
    const { weapons = [], loadouts = {} } = loadProgress() ?? {};
    const zone = new HuntingZoneController({ ...newProgress(trial.classId), weapons, loadouts }, trial);
    return { zone, engine: zone.createEngine() };
  }, [trial, round]);
  const { zone, engine } = hunt;
  zone.paused = showMissions;
  const reset = () => setRound((n) => n + 1);
  const controls = useZoneControls(hunt, showMissions, { keys: { KeyR: reset }, buttons: { [PAD.start]: reset } });

  useEffect(() => {
    const timer = setInterval(() => {
      if (!engine.still) redraw((n) => n + 1);
    }, 33);
    return () => clearInterval(timer);
  }, [engine]);

  // A click anywhere else gives the keys back to the ship
  useEffect(() => {
    const leave = (e: PointerEvent) => {
      const list = document.activeElement;
      if (list instanceof HTMLSelectElement && e.target !== list) list.blur();
    };
    window.addEventListener('pointerdown', leave, true);
    return () => window.removeEventListener('pointerdown', leave, true);
  }, []);

  const change = (part: Partial<Trial>) => setTrial({ ...trial, ...part });
  /** The value is the class of a usual ship or the id of a built one. */
  const board = (value: string) => {
    const build = builds.find((b) => b.id === value);
    change({ classId: build?.classId ?? value, build });
  };
  const small = 'rounded-lg bg-[#12384a] px-2.5 py-1.5 text-sm text-white hover:bg-[#1b4f66]';
  const { result } = zone;

  const panel = (
    <div className={`${PANEL} pointer-events-auto absolute left-3 top-3 w-60 space-y-2 p-3`}>
      <div className="flex items-center justify-between">
        <span className="font-bold text-white">{onBack ? 'Test Flight' : 'Combat Test'}</span>
        <button onClick={() => setIsMuted(soundManager.toggleMute())} aria-label={isMuted ? 'Sound on' : 'Sound off'} title={isMuted ? 'Sound on' : 'Sound off'} className="rounded p-1 text-slate-200 hover:bg-[#12384a]">
          {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
      </div>
      <Choice label="Your ship" value={trial.build?.id ?? trial.classId} onChange={board} groups={[
        ['From Haven Reach', ZONE_SHIPS.map((s) => [s.classId, `${s.title} (${s.role})`])],
        ['From your shipyard', builds.map((b) => [b.id, `${b.name} (${zoneShipFor(b.classId).title})`])],
      ]} />
      <div className="grid grid-cols-2 gap-2">
        {SLOTS.map((slot) => (
          <Choice key={slot} label={SLOT_NAMES[slot]} value={trial.fit?.[slot] ?? slot} onChange={(id) => change({ fit: { ...trial.fit, [slot]: id } })}
            options={MODULES.filter((m) => m.slot === slot).map((m) => [m.id, shortName(m)])} />
        ))}
      </div>
      <Choice label="Enemy" value={trial.lineup} onChange={(lineup) => change({ lineup })} options={LINEUPS.map((l) => [l.id, l.name])} />
      <Choice label="How many" value={String(trial.count)} onChange={(count) => change({ count: Number(count) })} options={Array.from({ length: TRIAL.most }, (_, i) => [String(i + 1), String(i + 1)])} />
      <div className="flex gap-2 pt-1">
        <button onClick={(e) => { reset(); e.currentTarget.blur(); }} className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-cyan-300 px-3 py-1.5 text-sm font-bold text-slate-950 hover:bg-cyan-200">
          <RotateCcw size={15} /> Reset (R)
        </button>
        <button onClick={() => (onBack ? onBack() : setShowMissions(true))} className={small}>{onBack ? 'Shipyard' : 'Leave'}</button>
      </div>
    </div>
  );

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#06131d]">
      <ThreeCanvas
        engine={engine}
        cameraMode="follow"
        cornerClass="right-3 top-3"
        selectedTargetId={zone.player.ship.targetId}
        onSelectShip={(id) => zone.select(engine, id)}
      />
      {!showMissions && (
        <ZoneHud
          zone={zone} engine={engine} isMuted={isMuted} test={panel}
          onToggleMute={() => setIsMuted(soundManager.toggleMute())}
          onFire={controls.fire} onSkillDown={controls.skillDown} onSkillUp={controls.skillUp} onSpecial={controls.special}
        />
      )}
      {result && !showMissions && (
        <div className="pointer-events-none absolute left-1/2 top-[24%] z-20 -translate-x-1/2 text-center [text-shadow:0_2px_8px_#000,0_0_3px_#000]">
          <div className={`text-4xl font-bold ${result.won ? 'text-emerald-300' : 'text-red-300'}`}>{result.won ? 'Won' : 'Lost'} in {result.seconds.toFixed(0)} s</div>
          <div className="mt-1 text-lg text-white">Press R to fight again</div>
        </div>
      )}
      {showMissions && <MissionSelectModal currentMission={mission} onStart={onSelectMission} onClose={() => setShowMissions(false)} />}
    </div>
  );
};
