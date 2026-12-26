import React, { useEffect, useState } from 'react';
import { soundManager } from '../../audio/soundManager';
import { MISSIONS } from '../../game/shipPresets';
import { setCourse } from '../../game/helm';
import type { RaidRole } from '../../game/BossRaidModeController';
import { HuntingZoneController } from '../../game/zone/HuntingZoneController';
import { forgetProgress, loadProgress, newProgress, saveProgress } from '../../game/zone/zoneProgress';
import { MissionSelectModal } from '../MissionSelectModal';
import { ThreeCanvas } from '../ThreeCanvas';
import type { Mission } from '../../types';
import { PAD } from '../useGamepad';
import { SHIP_KEYS, ShipPage } from './ShipPage';
import { ShipSelect } from './ShipSelect';
import { Hunt, useZoneControls } from './useZoneControls';
import { ZoneHud } from './ZoneHud';

interface HuntingZoneProps {
  mission: Mission;
  onSelectMission: (mission: Mission, role?: RaidRole) => void;
}

/** The open hunting map: its own screen with ship select, controls and display. */
export const HuntingZone: React.FC<HuntingZoneProps> = ({ mission, onSelectMission }) => {
  const [hunt, setHunt] = useState<Hunt | null>(null);
  const [saved, setSaved] = useState(loadProgress);
  const [choosing, setChoosing] = useState(true);
  const [showMissions, setShowMissions] = useState(false);
  const [showMap, setShowMap] = useState(false);
  /** The page for the parts of the ship is open. */
  const [fitting, setFitting] = useState(false);
  const [isMuted, setIsMuted] = useState(soundManager.getMuted());
  const [, redraw] = useState(0);

  const busy = choosing || showMissions || fitting;
  if (hunt) hunt.zone.paused = busy;

  const launch = (classId: string) => {
    const progress = hunt?.zone.progress ?? saved ?? newProgress(classId);
    progress.classId = classId;
    const zone = new HuntingZoneController(progress);
    setHunt({ zone, engine: zone.createEngine() });
    setSaved(progress);
    saveProgress(progress);
    setChoosing(false);
  };

  const startOver = () => {
    forgetProgress();
    setHunt(null);
    setSaved(null);
  };

  // Drawing the display
  useEffect(() => {
    if (!hunt) return;
    const { zone } = hunt;
    let revision = zone.revision;
    let sinceSave = 0;
    const timer = setInterval(() => {
      if (!hunt.engine.still) redraw((n) => n + 1);
      sinceSave += 33;
      if (zone.revision !== revision && sinceSave > 1500) {
        revision = zone.revision;
        sinceSave = 0;
        saveProgress(zone.progress);
      }
    }, 33);
    const keep = () => saveProgress(zone.progress);
    window.addEventListener('pagehide', keep);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', keep);
      keep();
    };
  }, [hunt]);

  /** To the outpost, the only place that repairs a hull. */
  const home = () => {
    if (!hunt) return;
    const { ship } = hunt.zone.player;
    const out = Math.hypot(ship.position.x, ship.position.z);
    if (out > 40) setCourse(ship, (ship.position.x / out) * 32, (ship.position.z / out) * 32);
  };
  const { fire, skillDown, skillUp, special } = useZoneControls(hunt, busy, {
    keys: { KeyK: home, KeyM: () => setShowMap((on) => !on), ...Object.fromEntries(SHIP_KEYS.map((key) => [key, () => setFitting(true)])), Escape: () => setShowMap(false) },
    buttons: { [PAD.up]: () => setShowMap((on) => !on), [PAD.down]: () => setFitting(true), [PAD.start]: () => setChoosing(true) },
  });

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#06131d]">
      {hunt && (
        <>
          <ThreeCanvas
            engine={hunt.engine}
            cameraMode="follow"
            cornerClass="left-3 top-[132px]"
            selectedTargetId={hunt.zone.player.ship.targetId}
            onSelectShip={(id) => hunt.zone.select(hunt.engine, id)}
          />
          {!busy && (
            <ZoneHud
              zone={hunt.zone}
              engine={hunt.engine}
              isMuted={isMuted}
              showMap={showMap}
              onToggleMap={() => setShowMap(!showMap)}
              onToggleMute={() => setIsMuted(soundManager.toggleMute())}
              onShips={() => setChoosing(true)}
              onParts={() => setFitting(true)}
              onFire={fire}
              onSkillDown={skillDown}
              onSkillUp={skillUp}
              onSpecial={special}
            />
          )}
        </>
      )}
      {hunt && fitting && <ShipPage zone={hunt.zone} onClose={() => { saveProgress(hunt.zone.progress); setFitting(false); }} />}
      {choosing && (
        <ShipSelect
          progress={hunt?.zone.progress ?? saved}
          onClose={hunt ? () => setChoosing(false) : undefined}
          onLaunch={launch}
          onStartOver={startOver}
          onLeave={() => setShowMissions(true)}
          onTest={() => onSelectMission(MISSIONS.find((m) => m.isCombatTest)!)}
          onWar={() => onSelectMission(MISSIONS.find((m) => m.isWar)!)}
          onYard={() => onSelectMission(MISSIONS.find((m) => m.isShipyard)!)}
          onRaid={() => onSelectMission(MISSIONS.find((m) => m.raid === 'singingStorm')!)}
        />
      )}
      {showMissions && (
        <MissionSelectModal
          currentMission={mission}
          onStart={onSelectMission}
          onClose={() => setShowMissions(false)}
        />
      )}
    </div>
  );
};
