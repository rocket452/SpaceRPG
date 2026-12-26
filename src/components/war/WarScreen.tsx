import React, { useCallback, useEffect, useState } from 'react';
import { soundManager } from '../../audio/soundManager';
import { setCourse } from '../../game/helm';
import type { SpaceCombatEngine } from '../../game/spaceCombatEngine';
import { raise, type Track, TRACKS } from '../../game/war/heroes';
import { Aegis } from '../../game/war/aegis';
import { Kestrel } from '../../game/war/kestrel';
import { WarController } from '../../game/war/WarController';
import { HOME } from '../../game/war/warData';
import type { Mission } from '../../types';
import { MissionSelectModal } from '../MissionSelectModal';
import { ThreeCanvas } from '../ThreeCanvas';
import { PAD } from '../useGamepad';
import { useZoneControls } from '../zone/useZoneControls';
import { WarHud } from './WarHud';
import { WarResult } from './WarResult';
import { WarShop } from './WarShop';
import { type WarChoice, WarStart } from './WarStart';

interface WarScreenProps {
  mission: Mission;
  onSelectMission: (mission: Mission) => void;
}

/** Glass Moons: a war between two computer commanders, with the player as the hero of one side. */
export const WarScreen: React.FC<WarScreenProps> = ({ mission, onSelectMission }) => {
  const twinFangs = mission.id === 'mission_twin_fangs';
  const [game, setGame] = useState<{ zone: WarController; engine: SpaceCombatEngine; choice: WarChoice } | null>(null);
  const [showMissions, setShowMissions] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [showShop, setShowShop] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [isMuted, setIsMuted] = useState(soundManager.getMuted());
  const [, redraw] = useState(0);
  const war = game?.zone;
  const over = !!war?.result && war.time > endOf(war);
  const busy = !game || showMissions || showShop || leaving || over;
  if (war) war.paused = busy;

  const start = (choice: WarChoice) => {
    const zone = new WarController(choice.classId, choice.level, { twinFangs });
    setGame({ zone, engine: zone.createEngine(), choice });
    setShowMap(false);
    setShowShop(false);
  };

  useEffect(() => {
    if (!game) return;
    const timer = setInterval(() => !game.engine.still && redraw((n) => n + 1), 33);
    return () => clearInterval(timer);
  }, [game]);

  const improve = useCallback((track: Track) => {
    if (!war || !raise(war.player, track)) return;
    soundManager.playPickup();
    if (track === 'ultimate') war.banner = null;
    war.revision++;
  }, [war]);
  const join = () => { war?.join(); };
  const home = () => {
    if (!war) return;
    war.player.joining = false;
    setCourse(war.player.ship, HOME.tide.x, HOME.tide.z + 60);
  };
  const rally = () => { war?.callRally(); };
  const ultimate = () => { war?.useUltimate(); };
  const map = () => setShowMap((on) => !on);
  const shop = () => setShowShop(true);

  const { fire, skillDown, skillUp, special } = useZoneControls(game, busy, {
    reactor: war?.player.tricks instanceof Kestrel ? war.player.tricks : undefined,
    air: war?.player.air,
    keys: {
      KeyM: map, KeyB: shop, KeyR: rally, KeyF: ultimate, KeyT: () => { war?.player.air?.recall(); if (war?.player.tricks instanceof Aegis) war.player.tricks.recall(); }, KeyJ: join, KeyK: home, KeyV: () => war && (war.watching = !war.watching), Escape: () => setShowMap(false),
      ...Object.fromEntries(TRACKS.map((track, i) => [`Digit${6 + i}`, () => improve(track)])),
    },
    buttons: { [PAD.up]: map, [PAD.down]: shop, [PAD.b]: rally, [PAD.lt]: join, [PAD.rightStick]: ultimate, [PAD.start]: () => setLeaving(true) },
  });

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#06131d]">
      {game && war && (
        <>
          <ThreeCanvas
            engine={game.engine}
            cameraMode="follow"
            cornerClass="left-3 top-[182px]"
            selectedTargetId={war.player.ship.targetId}
            onSelectShip={(id) => war.select(game.engine, id)}
          />
          {!showShop && !showMissions && !over && (
            <WarHud
              war={war} engine={game.engine} isMuted={isMuted} showMap={showMap}
              onToggleMap={map} onToggleMute={() => setIsMuted(soundManager.toggleMute())} onShop={shop} onLeave={() => setLeaving(true)}
              onFire={fire} onSkillDown={skillDown} onSkillUp={skillUp} onSpecial={special} onRally={rally} onUltimate={ultimate} onJoin={join} onRaise={improve}
            />
          )}
          {showShop && <WarShop war={war} onClose={() => setShowShop(false)} />}
          {over && !showMissions && <WarResult war={war} onAgain={() => start(game.choice)} onSetup={() => setGame(null)} />}
          {leaving && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/50">
              <div className="rounded-2xl bg-[#071621]/95 p-6 text-slate-100">
                <h2 className="text-xl font-bold text-white">Leave this war?</h2>
                <p className="mt-1 text-sm text-slate-300">It is not saved.</p>
                <div className="mt-5 flex gap-3">
                  <button onClick={() => { setLeaving(false); setGame(null); }} className="rounded-lg border border-slate-600 px-4 py-2 text-slate-200 hover:bg-slate-800">Leave</button>
                  <button autoFocus onClick={() => setLeaving(false)} className="rounded-lg bg-cyan-300 px-6 py-2 font-bold text-slate-950 hover:bg-cyan-200">Keep fighting</button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
      {!game && !showMissions && <WarStart twinFangs={twinFangs} onStart={start} onLeave={() => setShowMissions(true)} />}
      {showMissions && <MissionSelectModal currentMission={mission} onStart={onSelectMission} onClose={() => setShowMissions(false)} />}
    </div>
  );
};

/** The station falls apart for a moment before the result covers it. */
const endOf = (war: WarController) => war.result!.minutes * 60 + 4;
