import React, { useCallback, useEffect, useRef, useState } from 'react';
import { soundManager } from '../../audio/soundManager';
import { MISSIONS } from '../../game/shipPresets';
import type { SpaceCombatEngine } from '../../game/spaceCombatEngine';
import { HuntingZoneController } from '../../game/zone/HuntingZoneController';
import { forgetProgress, loadProgress, newProgress, saveProgress } from '../../game/zone/zoneProgress';
import { MissionSelectModal } from '../MissionSelectModal';
import { ThreeCanvas } from '../ThreeCanvas';
import type { Mission } from '../../types';
import { PAD, useGamepad } from '../useGamepad';
import { ShipSelect } from './ShipSelect';
import { ZoneHud } from './ZoneHud';

interface HuntingZoneProps {
  mission: Mission;
  onSelectMission: (mission: Mission) => void;
}

interface Hunt {
  zone: HuntingZoneController;
  engine: SpaceCombatEngine;
}

/** An ability pressed this many seconds too early is used as soon as it is ready. */
const EARLY = 0.45;
const STEER = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

/** The open hunting map: its own screen with ship select, controls and display. */
export const HuntingZone: React.FC<HuntingZoneProps> = ({ mission, onSelectMission }) => {
  const [hunt, setHunt] = useState<Hunt | null>(null);
  const [saved, setSaved] = useState(loadProgress);
  const [choosing, setChoosing] = useState(true);
  const [showMissions, setShowMissions] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [isMuted, setIsMuted] = useState(soundManager.getMuted());
  const [, redraw] = useState(0);
  const keys = useRef(new Set<string>());
  const turning = useRef(false);
  const stick = useRef({ turn: 0, push: 0 });
  const early = useRef<{ what: 'skill' | 'special'; until: number } | null>(null);
  const holdingSkill = useRef(false);

  const busy = choosing || showMissions;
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

  // Flying, and drawing the display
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
      const { ship } = zone.player;
      if (zone.paused || ship.isDestroyed) return;
      const down = (...codes: string[]) => +codes.some((code) => keys.current.has(code));
      const turn = down('KeyA', 'ArrowLeft') - down('KeyD', 'ArrowRight') || stick.current.turn;
      const push = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown') || stick.current.push;
      if (turn || push) zone.takeHelm();
      if (turn) ship.targetAngularVelocity = (turn * ship.shipClass.turnRate * Math.PI) / 180;
      else if (turning.current) ship.targetAngularVelocity = 0;
      turning.current = !!turn;
      const top = ship.shipClass.maxSpeed;
      if (push) ship.targetSpeed = Math.max(-top * 0.25, Math.min(top, ship.targetSpeed + (push * top) / 16));
    }, 33);
    const keep = () => saveProgress(zone.progress);
    window.addEventListener('pagehide', keep);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', keep);
      keep();
    };
  }, [hunt]);

  const attack = useCallback(() => {
    if (!hunt) return;
    const { zone, engine } = hunt;
    if (zone.player.attacking && zone.mobById(zone.player.ship.targetId)) zone.stopAttack();
    else zone.attack(engine);
  }, [hunt]);
  const isWisp = (zone: HuntingZoneController) => zone.player.setup.classId === 'vector_dragoon';
  const skillDown = useCallback(() => {
    if (!hunt) return;
    const { zone, engine } = hunt;
    holdingSkill.current = true;
    const wait = zone.skillWait();
    // The Wisp charges for as long as the key is held, so it can wait longer
    if (wait > 0 && (isWisp(zone) || wait < EARLY)) early.current = { what: 'skill', until: zone.time + wait + 0.1 };
    else if (isWisp(zone)) zone.charge(engine);
    else zone.useSkill(engine);
  }, [hunt]);
  const skillUp = useCallback(() => {
    holdingSkill.current = false;
    if (!hunt || !hunt.zone.player.ship.plasmaCharge?.isCharging) return;
    const { zone, engine } = hunt;
    engine.releasePlasmaCharge(zone.player.ship, zone.mobById(zone.player.ship.targetId));
  }, [hunt]);
  const special = useCallback(() => {
    if (!hunt || hunt.zone.player.ship.isDestroyed) return;
    const { zone, engine } = hunt;
    const wait = zone.specialWait();
    if (wait > 0 && wait < EARLY) early.current = { what: 'special', until: zone.time + wait + 0.1 };
    else zone.useSpecial(engine);
  }, [hunt]);

  // Abilities that were pressed a moment too early
  useEffect(() => {
    if (!hunt) return;
    const { zone, engine } = hunt;
    early.current = null;
    const timer = setInterval(() => {
      const next = early.current;
      if (!next || zone.paused) return;
      const charging = next.what === 'skill' && isWisp(zone);
      if (zone.time > next.until + 0.3 || zone.player.ship.isDestroyed || (charging && !holdingSkill.current)) early.current = null;
      else if ((next.what === 'skill' ? zone.skillWait() : zone.specialWait()) <= 0) {
        early.current = null;
        if (next.what === 'special') zone.useSpecial(engine);
        else if (charging) zone.charge(engine);
        else zone.useSkill(engine);
      }
    }, 16);
    return () => clearInterval(timer);
  }, [hunt]);

  useGamepad(!!hunt && !busy, {
    onSticks: (left) => (stick.current = { turn: left ? -left.x : 0, push: left && Math.abs(left.y) > 0.35 ? -left.y : 0 }),
    onPress: (button) => {
      const { zone, engine } = hunt!;
      if (button === PAD.a || button === PAD.rt) attack();
      else if (button === PAD.x) skillDown();
      else if (button === PAD.y) special();
      else if (button === PAD.lb || button === PAD.rb) {
        engine.cycleTarget(zone.player.ship);
        zone.stopAttack();
      } else if (button === PAD.b) {
        zone.takeHelm();
        zone.player.ship.targetSpeed = 0;
      } else if (button === PAD.up) setShowMap((on) => !on);
      else if (button === PAD.start) setChoosing(true);
    },
    onRelease: (button) => button === PAD.x && skillUp(),
  });

  useEffect(() => {
    if (!hunt || busy) {
      keys.current.clear();
      return;
    }
    const { zone, engine } = hunt;
    const noteDirection = () => {
      const on = (a: string, b: string) => +(keys.current.has(a) || keys.current.has(b));
      // Sideways for the dash: the ship's +X is on the left when you look along the nose
      engine.activeMovementKeys = { x: on('KeyA', 'ArrowLeft') - on('KeyD', 'ArrowRight'), z: on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown') };
    };
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const first = !keys.current.has(e.code);
      const known = STEER.includes(e.code) || ['Space', 'Tab', 'KeyH', 'KeyE', 'KeyQ', 'KeyX', 'KeyM', 'Escape', 'Digit1', 'Digit2', 'Digit3'].includes(e.code);
      if (!known) return;
      e.preventDefault();
      keys.current.add(e.code);
      noteDirection();
      if (!first) return;
      switch (e.code) {
        case 'Space': case 'Digit1': attack(); break;
        case 'KeyE': case 'Digit2': skillDown(); break;
        case 'KeyQ': case 'Digit3': special(); break;
        case 'Tab': case 'KeyH':
          engine.cycleTarget(zone.player.ship);
          zone.stopAttack();
          break;
        case 'KeyX':
          zone.takeHelm();
          zone.player.ship.targetSpeed = 0;
          break;
        case 'KeyM': setShowMap((on) => !on); break;
        case 'Escape':
          setShowMap(false);
          zone.stopAttack();
          zone.player.ship.targetId = null;
          break;
      }
    };
    const release = (e: KeyboardEvent) => {
      keys.current.delete(e.code);
      noteDirection();
      if (e.code === 'KeyE' || e.code === 'Digit2') skillUp();
    };
    const blur = () => {
      keys.current.clear();
      noteDirection();
      skillUp();
    };
    window.addEventListener('keydown', press);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', press);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', blur);
    };
  }, [hunt, busy, attack, skillDown, skillUp, special]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#06131d]">
      {hunt && (
        <>
          <ThreeCanvas
            engine={hunt.engine}
            cameraMode="follow"
            cornerClass="bottom-3 right-3 max-[1180px]:bottom-auto max-[1180px]:left-3 max-[1180px]:right-auto max-[1180px]:top-[76px]"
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
              onAttack={attack}
              onSkillDown={skillDown}
              onSkillUp={skillUp}
              onSpecial={special}
              onThrottle={(speed) => { hunt.zone.takeHelm(); hunt.zone.player.ship.targetSpeed = speed; }}
            />
          )}
        </>
      )}
      {choosing && (
        <ShipSelect
          progress={hunt?.zone.progress ?? saved}
          onClose={hunt ? () => setChoosing(false) : undefined}
          onLaunch={launch}
          onStartOver={startOver}
          onLeave={() => setShowMissions(true)}
          onRaid={() => onSelectMission(MISSIONS.find((m) => m.raid === 'singingStorm')!)}
        />
      )}
      {showMissions && (
        <MissionSelectModal
          currentMission={mission}
          selectedRaidRole="tank"
          onSelectMission={onSelectMission}
          onSelectRaidRole={() => undefined}
          onClose={() => setShowMissions(false)}
        />
      )}
    </div>
  );
};
