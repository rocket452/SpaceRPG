import React, { useEffect, useState } from 'react';
import { soundManager } from '../../audio/soundManager';
import { MISSIONS } from '../../game/shipPresets';
import type { RaidRole } from '../../game/BossRaidModeController';
import { HuntingZoneController } from '../../game/zone/HuntingZoneController';
import { forgetProgress, loadProgress, newProgress, saveProgress } from '../../game/zone/zoneProgress';
import { MissionSelectModal } from '../MissionSelectModal';
import { ThreeCanvas } from '../ThreeCanvas';
import type { Mission } from '../../types';
import { PAD } from '../useGamepad';
import { Inventory } from './Inventory';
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
  const [showHold, setShowHold] = useState(false);
  const [isMuted, setIsMuted] = useState(soundManager.getMuted());
  const [, redraw] = useState(0);

  const busy = choosing || showMissions || showHold;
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
      redraw((n) => n + 1);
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

  const { fire, skillDown, skillUp, special } = useZoneControls(hunt, busy, {
    keys: { KeyM: () => setShowMap((on) => !on), KeyI: () => setShowHold(true), Escape: () => setShowMap(false) },
    buttons: { [PAD.up]: () => setShowMap((on) => !on), [PAD.down]: () => setShowHold(true), [PAD.start]: () => setChoosing(true) },
  });

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#06131d]">
      {hunt && (
        <>
          <ThreeCanvas
            engine={hunt.engine}
            cameraMode="follow"
            cornerClass="bottom-3 right-3 max-[1500px]:bottom-auto max-[1500px]:left-3 max-[1500px]:right-auto max-[1500px]:top-[124px]"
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
              onHold={() => setShowHold(true)}
              onFire={fire}
              onSkillDown={skillDown}
              onSkillUp={skillUp}
              onSpecial={special}
            />
          )}
        </>
      )}
      {hunt && showHold && <Inventory zone={hunt.zone} onClose={() => { saveProgress(hunt.zone.progress); setShowHold(false); }} />}
      {choosing && (
        <ShipSelect
          progress={hunt?.zone.progress ?? saved}
          onClose={hunt ? () => setChoosing(false) : undefined}
          onLaunch={launch}
          onStartOver={startOver}
          onLeave={() => setShowMissions(true)}
          onTest={() => onSelectMission(MISSIONS.find((m) => m.isCombatTest)!)}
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
