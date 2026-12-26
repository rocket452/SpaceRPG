import React, { useCallback, useEffect, useState } from 'react';
import { soundManager } from '../../audio/soundManager';
import type { RaidRole } from '../../game/BossRaidModeController';
import type { RaidBattle } from '../../game/raid/RaidBattle';
import { loadRecord, RaidRecord, saveRecord } from '../../game/raid/raidProgress';
import { gearBonus } from '../../game/raid/raidRewards';
import { MISSIONS } from '../../game/shipPresets';
import type { SpaceCombatEngine } from '../../game/spaceCombatEngine';
import type { Mission } from '../../types';
import { MissionSelectModal } from '../MissionSelectModal';
import { ThreeCanvas } from '../ThreeCanvas';
import { RaidHud } from './RaidHud';
import type { RaidKit } from './raidKit';
import { RaidResult } from './RaidResult';
import { RAIDS } from './raids';
import { RoleSelect } from './RoleSelect';
import { usePilot } from './usePilot';

interface RaidScreenProps {
  kit: RaidKit;
  mission: Mission;
  onSelectMission: (mission: Mission, role?: RaidRole) => void;
}
interface Attempt {
  raid: RaidBattle<any, any>;
  engine: SpaceCombatEngine;
}

/** Seconds from the end of the fight to its summary. */
const PAUSE = { won: 7.5, lost: 1.8 };

/** A raid: its own screen with role select, controls and display. */
export const RaidScreen: React.FC<RaidScreenProps> = ({ kit, mission, onSelectMission }) => {
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [record, setRecord] = useState(() => loadRecord(kit.id));
  const [choosing, setChoosing] = useState(true);
  const [showMissions, setShowMissions] = useState(false);
  const [fastest, setFastest] = useState(false);
  const [isMuted, setIsMuted] = useState(soundManager.getMuted());
  const [, redraw] = useState(0);
  const raid = attempt?.raid ?? null;
  const busy = choosing || showMissions;
  if (raid) raid.paused = busy;

  const change = useCallback((part: Partial<RaidRecord>) => {
    setRecord((before) => {
      const after = { ...before, ...part };
      saveRecord(kit.id, after);
      return after;
    });
  }, [kit]);

  const launch = () => {
    const next = kit.create(record.role, record.difficulty, gearBonus());
    setAttempt({ raid: next, engine: next.createEngine() });
    setFastest(false);
    setChoosing(false);
  };

  useEffect(() => {
    if (!attempt || !raid) return;
    let noted = false;
    const timer = setInterval(() => {
      if (!attempt.engine.still) redraw((n) => n + 1);
      if (noted || raid.stage !== 'won') return;
      noted = true;
      const saved = loadRecord(kit.id);
      const before = saved.best[raid.difficulty];
      const isBest = before === undefined || raid.elapsed < before;
      setFastest(isBest);
      change({ wins: saved.wins + 1, best: { ...saved.best, [raid.difficulty]: isBest ? raid.elapsed : before } });
    }, 33);
    return () => clearInterval(timer);
  }, [attempt, raid, kit, change]);

  useEffect(() => {
    if (raid?.view) raid.view.alwaysSteer = record.alwaysSteer;
  });

  const openMenu = useCallback(() => setChoosing(true), []);
  const toggleSteer = useCallback(() => change({ alwaysSteer: !loadRecord(kit.id).alwaysSteer }), [kit, change]);
  usePilot(raid, busy, { onMenu: openMenu, onSteer: toggleSteer });

  // Escape also leads back from the menu to the fight
  const canReturn = !!raid && raid.stage !== 'won' && raid.stage !== 'lost';
  useEffect(() => {
    if (!choosing || showMissions || !canReturn) return;
    const back = (e: KeyboardEvent) => e.code === 'Escape' && setChoosing(false);
    window.addEventListener('keydown', back);
    return () => window.removeEventListener('keydown', back);
  }, [choosing, showMissions, canReturn]);

  const over = raid && (raid.stage === 'won' || raid.stage === 'lost') && raid.since > PAUSE[raid.stage];
  const gear = Object.values(gearBonus()).reduce((most, bonus) => Math.max(most, bonus), 0);

  return (
    <div className="relative h-screen w-screen overflow-hidden " style={{ background: kit.look.stage }}>
      {attempt && (
        <>
          <ThreeCanvas
            engine={attempt.engine}
            cameraMode="follow"
            cornerClass="bottom-3 right-3 max-[1340px]:bottom-[210px]"
            selectedTargetId={attempt.raid.player.ship.targetId}
            onSelectShip={(id) => attempt.raid.choose(id)}
          />
          {!busy && <RaidHud raid={attempt.raid} kit={kit} isMuted={isMuted} onToggleMute={() => setIsMuted(soundManager.toggleMute())} onMenu={openMenu} onSteer={toggleSteer} />}
          {over && !busy && <RaidResult raid={attempt.raid} kit={kit} fastest={fastest} onAgain={launch} onRoles={() => setChoosing(true)} onLeave={() => setShowMissions(true)} />}
        </>
      )}
      {choosing && (
        <RoleSelect
          kit={kit}
          raids={RAIDS}
          record={record}
          gear={gear}
          onClose={canReturn ? () => setChoosing(false) : undefined}
          onChange={change}
          onLaunch={launch}
          onLeave={() => setShowMissions(true)}
          onRaid={(id) => onSelectMission(MISSIONS.find((m) => m.raid === id)!)}
          onHunt={() => onSelectMission(MISSIONS.find((m) => m.isHuntingZone)!)}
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
