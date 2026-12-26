import React, { useState, useEffect, useRef, useCallback } from 'react';
import { SpaceCombatEngine } from './game/spaceCombatEngine';
import { StarbaseSiegeModeController } from './game/StarbaseSiegeModeController';
import { SHIP_CLASSES, MISSIONS, getShipAbilities } from './game/shipPresets';
import { PLAYABLE_SHIP_ARCHETYPES } from './game/ShipArchetypeDefinitions';
import { fireGuns } from './game/gunnery';
import { ShipClass, ShipEntity, Mission, Weapon } from './types';
import { WeaponHardpoint } from './game/WeaponHardpoint';
import { ThreeCanvas } from './components/ThreeCanvas';
import { clock } from './components/raid/RaidHud';
import { FleetHud } from './components/fleet/FleetHud';
import { FleetResult } from './components/fleet/FleetResult';
import { FleetShips } from './components/fleet/FleetShips';
import { FleetTouch } from './components/fleet/FleetTouch';
import { useFleetControls } from './components/fleet/useFleetControls';
import { useHelm } from './components/useHelm';
import { MissionSelectModal } from './components/MissionSelectModal';
import { BossRaidModeController, RaidRole } from './game/BossRaidModeController';
import { RaidScreen } from './components/raid/RaidScreen';
import { RAIDS } from './components/raid/raids';
import { CombatTest } from './components/zone/CombatTest';
import { HuntingZone } from './components/zone/HuntingZone';
import { WarScreen } from './components/war/WarScreen';
import { Shipyard } from './components/yard/Shipyard';
import { DuelResult } from './components/duel/DuelResult';
import { DuelSetup } from './components/duel/DuelSetup';
import { DuelRecord, loadDuel, saveDuel } from './components/duel/duelRecord';
import { Duel } from './game/duel/Duel';
import type { LoadoutId } from './game/duel/duelData';
import { soundManager } from './audio/soundManager';

/** These maps bring their own screen and engine. */
const hasOwnScreen = (m: Mission) => !!(m.isHuntingZone || m.isCombatTest || m.isShipyard || m.isWar || m.raid);

export default function App() {
  const [currentShipClass, setCurrentShipClass] = useState<ShipClass>(PLAYABLE_SHIP_ARCHETYPES.vanguard_brawler);
  const [currentMission, setCurrentMission] = useState<Mission>(() => {
    // ?duel, ?storm, ?sun, ?zone, ?war, ?fangs, ?test and ?yard open the duel, a raid, the hunting zone, the war, the combat test or the shipyard, and so does the published page (see scripts/build-page.mjs)
    const asked = new URLSearchParams(window.location.search);
    const start = ['duel', 'storm', 'sun', 'zone', 'war', 'fangs', 'test', 'yard'].find((name) => asked.has(name)) ?? document.documentElement.dataset.start;
    return MISSIONS.find((m) => (start === 'duel' ? m.isDuel : start === 'storm' ? m.raid === 'singingStorm' : start === 'sun' ? m.raid === 'hollowSun' : start === 'zone' ? m.isHuntingZone : start === 'fangs' ? m.id === 'mission_twin_fangs' : start === 'war' ? m.isWar : start === 'yard' ? m.isShipyard : start === 'test' ? m.isCombatTest : m.isBossRaidMode)) ?? MISSIONS[0];
  });
  const [raidRole, setRaidRole] = useState<RaidRole>('tank');

  // Modal dialogs
  const [showHangar, setShowHangar] = useState(!!currentMission.isDuel);
  const [showMissions, setShowMissions] = useState(false);

  // Settings & Responsive Detection
  const [cameraMode, setCameraMode] = useState<'follow' | 'target' | 'isometric'>('follow');
  const [isMuted, setIsMuted] = useState(false);
  const [duelRecord, setDuelRecord] = useState(loadDuel);
  useEffect(() => saveDuel(duelRecord), [duelRecord]);

  // Auto-detect mobile / tablet / small screens, but allow user toggle
  const detectCompactMode = () => {
    if (typeof window === 'undefined') return false;
    const isSmallWidth = window.innerWidth < 960;
    const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    return isSmallWidth || (isTouchDevice && window.innerWidth < 1280);
  };

  const [useCompactHud, setUseCompactHud] = useState(detectCompactMode);

  useEffect(() => {
    const handleResize = () => {
      setUseCompactHud(detectCompactMode());
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Combat Engine state holder
  const engineRef = useRef<SpaceCombatEngine | null>(null);
  const [, setTick] = useState(0); // For forcing UI updates every frame

  // Helper: Extract weapons from ship class or hardpoints safely
  const getShipWeapons = (sc: ShipClass): Weapon[] => {
    if (sc.weaponSlots && Array.isArray(sc.weaponSlots)) {
      return sc.weaponSlots.map((w) => ({ ...w, currentCooldown: 0 }));
    }
    if ((sc as any).hardpoints && Array.isArray((sc as any).hardpoints)) {
      return (sc as any).hardpoints.map((hp: any) => new WeaponHardpoint(hp).toWeapon());
    }
    return [];
  };

  // Helper: Instantiate player & enemy entities
  const initEngine = useCallback(
    (shipClass: ShipClass, mission: Mission, activeRaidRole: RaidRole = 'tank') => {
      const buildEntity = (
        id: string,
        sc: ShipClass,
        pos: { x: number; y: number; z: number },
        rotY: number,
        team: 'alpha' | 'beta',
        isPlayerFlag: boolean,
        initialSpeed: number,
        role?: ShipEntity['raidRole']
      ): ShipEntity => ({
        id,
        name: sc.name,
        isPlayer: isPlayerFlag,
        team,
        faction: sc.faction,
        shipClass: sc,
        carrierDesign: sc.carrierDesign || 'solaris',
        raidRole: role,
        position: pos,
        rotation: { x: 0, y: rotY, z: 0 },
        speed: initialSpeed,
        targetSpeed: initialSpeed,
        hull: sc.maxHull,
        maxHull: sc.maxHull,
        shields: {
          front: { current: sc.maxShieldPerArc, max: sc.maxShieldPerArc },
          starboard: { current: sc.maxShieldPerArc, max: sc.maxShieldPerArc },
          back: { current: sc.maxShieldPerArc, max: sc.maxShieldPerArc },
          port: { current: sc.maxShieldPerArc, max: sc.maxShieldPerArc },
        },
        subsystems: { weapons: 100, shields: 100, engines: 100, auxiliary: 100 },
        power: { ...sc.defaultPower },
        powerPreset: 'balanced',
        weapons: getShipWeapons(sc),
        abilities: getShipAbilities(sc),
        targetId: null,
        targetedSubsystem: null,
        isDestroyed: false,
      });

      if (mission.isBossRaidMode) {
        const tankClass = PLAYABLE_SHIP_ARCHETYPES.vanguard_brawler;
        const dpsClass = PLAYABLE_SHIP_ARCHETYPES.vector_dragoon;
        const supportClass = PLAYABLE_SHIP_ARCHETYPES.sanctuary_support;
        const bossClass = PLAYABLE_SHIP_ARCHETYPES.omega_leviathan_boss;

        const tankShip = buildEntity(
          'raid_tank_vanguard',
          tankClass,
          { x: 0, y: 0, z: 54 },
          0,
          'alpha',
          activeRaidRole === 'tank',
          0,
          'tank'
        );
        const dpsShip = buildEntity(
          'raid_dps_dragoon',
          dpsClass,
          { x: -55, y: 0, z: 52 },
          0.7,
          'alpha',
          activeRaidRole === 'dps',
          6,
          'dps'
        );
        const supportShip = buildEntity(
          'raid_support_sanctuary',
          supportClass,
          { x: 0, y: 0, z: 22 },
          0,
          'alpha',
          activeRaidRole === 'support',
          0,
          'support'
        );
        const bossShip = buildEntity(
          'raid_boss_leviathan',
          bossClass,
          { x: 0, y: 0, z: 110 },
          Math.PI,
          'beta',
          false,
          0,
          'boss'
        );

        const partyList = [tankShip, dpsShip, supportShip];
        const playerEntity = partyList.find((s) => s.isPlayer) || supportShip;
        const otherEntities = [...partyList.filter((s) => !s.isPlayer), bossShip];

        playerEntity.targetId = activeRaidRole === 'support' ? tankShip.id : bossShip.id;
        bossShip.targetId = tankShip.id;

        const engine = new SpaceCombatEngine(playerEntity, otherEntities);
        const raid = new BossRaidModeController(tankShip, dpsShip, supportShip, bossShip);
        engine.bossRaidController = raid;
        engine.enemies.push(...raid.generators.map((g) => g.ship));

        // Keep the raid lane and the space around the boss, where the crew circles it, free of asteroids
        engine.asteroids = engine.asteroids.filter(
          (a) =>
            (Math.abs(a.position.x) > 55 || a.position.z < -25 || a.position.z > 140) &&
            Math.hypot(a.position.x - bossShip.position.x, a.position.z - bossShip.position.z) > 118
        );

        setCurrentShipClass(playerEntity.shipClass);
        setCameraMode('isometric');
        engineRef.current = engine;
        setTick((t) => t + 1);
        return;
      }

      const playerEntity = buildEntity(
        'player_ship',
        shipClass,
        { x: 0, y: 0, z: 0 },
        0,
        'alpha',
        true,
        12
      );

      // Enemies
      const enemyEntities: ShipEntity[] = [];
      let enemyIndex = 1;

      mission.enemies.forEach((entry) => {
        let sc = SHIP_CLASSES.find((s) => s.id === entry.shipClassId) || PLAYABLE_SHIP_ARCHETYPES.vector_dragoon;
        let namePrefix = entry.namePrefix;

        // If mission enemy is same class as player's chosen ship, swap to opposing archetype
        if (sc.id === shipClass.id) {
          sc = shipClass.id === 'vanguard_brawler'
            ? PLAYABLE_SHIP_ARCHETYPES.vector_dragoon
            : PLAYABLE_SHIP_ARCHETYPES.vanguard_brawler;
          namePrefix = sc.name;
        }

        for (let i = 0; i < entry.count; i++) {
          const isSingleTarget = entry.count === 1 && mission.enemies.length === 1;
          const dist = isSingleTarget ? 220 : 180 + i * 35;
          const angle = isSingleTarget ? 0 : (i * Math.PI * 2) / entry.count + Math.PI / 4;

          const enemy = buildEntity(
            `enemy_${enemyIndex}`,
            sc,
            { x: Math.sin(angle) * dist, y: 0, z: Math.cos(angle) * dist },
            angle + Math.PI,
            'beta',
            false,
            4
          );
          enemy.name = entry.count === 1 ? namePrefix : `${namePrefix} ${i + 1}`;
          enemy.targetId = 'player_ship';
          enemyEntities.push(enemy);

          enemyIndex++;
        }
      });

      const engine = new SpaceCombatEngine(playerEntity, enemyEntities);

      if (mission.isSiegeMode) {
        playerEntity.position = { x: 0, y: 0, z: -190 };
        const siegeController = new StarbaseSiegeModeController(shipClass.faction);
        engine.siegeController = siegeController;
        // Generate asteroids distributed along the MOBA arena flanks
        engine.generateAsteroids(true);
        // Include alphaStarbase and betaStarbase in engine.enemies so they render in 3D scene and are targetable
        engine.enemies.push(siegeController.alphaStarbase, siegeController.betaStarbase);
        // Spawn initial minion waves immediately
        const alphaMinions = siegeController.waveSpawnerAlpha.spawnWave();
        const betaMinions = siegeController.waveSpawnerBeta.spawnWave();
        engine.enemies.push(...alphaMinions, ...betaMinions);
        setCameraMode('isometric');
      }

      // Default target closest facing enemy
      const initialTarget = engine.getSortedTargets(playerEntity)[0];
      if (initialTarget) {
        playerEntity.targetId = initialTarget.id;
      }

      engineRef.current = engine;
      setTick((t) => t + 1);
    },
    []
  );

  /** `enemy` keeps the weapons of the last enemy for a rematch. */
  const startDuel = (record: DuelRecord, enemy: LoadoutId = Math.random() < 0.5 ? 'broadside' : 'cannons') => {
    engineRef.current = new Duel(record.loadout, enemy, record.skill).engine;
    setCameraMode('target');
    setTick((t) => t + 1);
  };

  // Initialize engine on first load or mission change
  useEffect(() => {
    if (currentMission.isDuel) startDuel(duelRecord);
    else if (!hasOwnScreen(currentMission)) initEngine(currentShipClass, currentMission, raidRole);
  }, []);

  const handleTakeControlOfShip = useCallback((targetId: string) => {
    const engine = engineRef.current;
    if (!engine) return;

    const targetEnemyIdx = engine.enemies.findIndex((e) => e.id === targetId && !e.isDestroyed);
    if (targetEnemyIdx === -1) return;

    const targetShip = engine.enemies[targetEnemyIdx];
    const oldPlayer = engine.player;

    // Transform target ship into player while preserving class-specific abilities
    targetShip.isPlayer = true;
    // A plasma charge the computer had started would overheat in your hands
    delete targetShip.plasmaCharge;
    targetShip.targetAngularVelocity = 0; // or it keeps on with the turn the computer was making
    targetShip.abilities =
      targetShip.abilities && targetShip.abilities.length > 0
        ? targetShip.abilities
        : getShipAbilities(targetShip.shipClass);

    // Transform old player into AI ship keeping its abilities
    oldPlayer.isPlayer = false;
    oldPlayer.abilities =
      oldPlayer.abilities && oldPlayer.abilities.length > 0
        ? oldPlayer.abilities
        : getShipAbilities(oldPlayer.shipClass);

    if (engine.bossRaidController) {
      const boss = engine.bossRaidController.bossShip;
      targetShip.targetId =
        targetShip.raidRole === 'support' ? engine.bossRaidController.tankShip.id : boss.id;
      oldPlayer.targetId = boss.id;
    } else {
      targetShip.targetId = oldPlayer.id;
      oldPlayer.targetId = targetShip.id;
    }

    // Swap in engine
    engine.player = targetShip;
    targetShip.waypoint = null;
    engine.enemies[targetEnemyIdx] = oldPlayer;

    if (targetShip.raidRole === 'tank' || targetShip.raidRole === 'dps' || targetShip.raidRole === 'support') {
      setRaidRole(targetShip.raidRole);
    }

    engine.addLog(
      `You now fly ${targetShip.name}.`,
      'system'
    );

    setCurrentShipClass(targetShip.shipClass);
    setTick((t) => t + 1);
  }, []);

  // Redraws the display
  useEffect(() => {
    const interval = setInterval(() => {
      // Other maps run their own HUD timer. Don't redraw their entire tree a second time.
      const engine = engineRef.current;
      if (!engine || engine.still) return;
      setTick((t) => t + 1);

      // Raid: when your ship goes down you carry on in a surviving one
      const survivor = engine.player.isDestroyed ? engine.bossRaidController?.getSurvivors()[0] : undefined;
      if (survivor) handleTakeControlOfShip(survivor.id);
    }, 33);

    return () => clearInterval(interval);
  }, [handleTakeControlOfShip]);

  const engineNow = engineRef.current;
  const inBattle = !!engineNow && !showHangar && !showMissions;
  useHelm(engineNow, inBattle);
  useFleetControls(engineNow, inBattle);

  // Escape goes back from the ships and missions to the battle
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.code !== 'Escape' || !engineRef.current?.paused) return;
      setShowHangar(false);
      setShowMissions(false);
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  const selectMission = (mission: Mission, role = raidRole) => {
    setCurrentMission(mission);
    setRaidRole(role);
    setShowHangar(!!mission.isDuel); // the duel starts with the choice of weapons
    if (mission.isDuel) startDuel(duelRecord);
    else if (hasOwnScreen(mission)) engineRef.current = null; // it runs its own engine
    else initEngine(currentShipClass, mission, role);
  };

  const raidKit = RAIDS.find((kit) => kit.id === currentMission.raid);
  if (raidKit) return <RaidScreen key={raidKit.id} kit={raidKit} mission={currentMission} onSelectMission={selectMission} />;
  if (currentMission.isWar) return <WarScreen key={currentMission.id} mission={currentMission} onSelectMission={selectMission} />;
  if (currentMission.isShipyard) return <Shipyard mission={currentMission} onSelectMission={selectMission} />;
  if (currentMission.isCombatTest) return <CombatTest mission={currentMission} onSelectMission={selectMission} />;
  if (currentMission.isHuntingZone) return <HuntingZone mission={currentMission} onSelectMission={selectMission} />;

  const engine = engineRef.current;
  if (!engine) return null;

  const player = engine.player;
  const playerTeam = player.team || (player.isPlayer ? 'alpha' : 'beta');
  const activeHostiles = engine.enemies.filter(
    (e) => !e.isDestroyed && (e.team || (e.isPlayer ? 'alpha' : 'beta')) !== playerTeam
  );
  const targetEnemy = engine.enemies.find((e) => e.id === player.targetId && !e.isDestroyed) || null;

  const { bossRaidController: raid, siegeController: siege } = engine;
  const result = (raid ?? siege)?.matchResult;
  const won = result ? result === 'victory' : activeHostiles.length === 0;
  const lost = result ? result === 'defeat' : player.isDestroyed;
  const { duel } = engine;
  const restart = () => (duel ? startDuel(duelRecord, duel.foe.loadout.id) : initEngine(currentShipClass, currentMission, raidRole));
  const Hud = useCompactHud ? FleetTouch : FleetHud;
  engine.paused = showHangar || showMissions;
  if (duel?.result === 'won' && !duel.counted) {
    duel.counted = true;
    const { skill } = duel;
    window.setTimeout(() => setDuelRecord((r) => ({ ...r, won: { ...r.won, [skill]: (r.won[skill] ?? 0) + 1 } })));
  }

  return (
    <div className="relative h-screen w-screen select-none overflow-hidden bg-[#050c14] font-sans text-slate-100">
      <ThreeCanvas
        engine={engine}
        cameraMode={cameraMode}
        selectedTargetId={player.targetId}
        onSelectShip={(id) => {
          // As in Haven Reach: the first click picks an enemy, every further one fires at it
          if (id === player.targetId && id === targetEnemy?.id && activeHostiles.includes(targetEnemy)) fireGuns(engine);
          else player.targetId = id;
        }}
        cornerClass={useCompactHud ? 'top-[160px] right-2 max-sm:top-[256px]' : 'right-3 top-[276px]'}
      />

      <Hud
        engine={engine}
        mission={currentMission}
        target={targetEnemy}
        cameraMode={cameraMode}
        isMuted={isMuted}
        onCamera={setCameraMode}
        onMute={() => setIsMuted(soundManager.toggleMute())}
        onShips={() => setShowHangar(true)}
        onMissions={() => setShowMissions(true)}
        onRestart={restart}
        onTakeOver={handleTakeControlOfShip}
        onLayout={() => setUseCompactHud(!useCompactHud)}
      />

      {duel?.result && !showHangar && (
        <DuelResult
          duel={duel}
          onAgain={restart}
          onWeapons={() => setShowHangar(true)}
          onMissions={() => setShowMissions(true)}
          onNext={(skill) => { setDuelRecord({ ...duelRecord, skill }); startDuel({ ...duelRecord, skill }); }}
        />
      )}
      {!duel && (won || lost) && (
        <FleetResult
          won={won}
          title={won ? 'Victory' : raid ? 'The crew was lost' : siege && !player.isDestroyed ? 'Your starbase was destroyed' : 'Your ship was lost'}
          text={won ? (raid ? `You brought down the Omega Leviathan in ${clock(raid.elapsedTime)}.` : `${currentMission.title} is done.`)
            : raid ? `The Omega Leviathan had ${Math.ceil((raid.bossShip.hull / raid.bossShip.maxHull) * 100)}% of its hull left. Block every beam, leave the ground that burns, and follow the open side when it turns away.`
              : 'Keep your strongest shield side towards the enemy. Shields come back slowly, so turn a worn side away. The arrow keys move strength to a side from the other three.'}
          onAgain={restart}
          onShips={() => setShowHangar(true)}
          onMissions={() => setShowMissions(true)}
        />
      )}

      {showHangar && duel && (
        <DuelSetup
          record={duelRecord}
          onChange={(change) => setDuelRecord({ ...duelRecord, ...change })}
          onStart={() => { startDuel(duelRecord); setShowHangar(false); }}
          onMissions={() => setShowMissions(true)}
          onClose={duel.time > 0 && !duel.result ? () => setShowHangar(false) : undefined}
        />
      )}
      {showHangar && !duel && (
        <FleetShips
          current={currentShipClass}
          crewOnly={!!raid}
          onLaunch={(shipClass) => {
            const role = shipClass.id === 'vanguard_brawler' ? 'tank' : shipClass.id === 'vector_dragoon' ? 'dps' : 'support';
            setShowHangar(false);
            setCurrentShipClass(shipClass);
            if (raid) setRaidRole(role);
            initEngine(shipClass, currentMission, raid ? role : raidRole);
          }}
          onClose={() => setShowHangar(false)}
        />
      )}
      {showMissions && <MissionSelectModal currentMission={currentMission} selectedRaidRole={raidRole} onStart={selectMission} onClose={() => setShowMissions(false)} />}
    </div>
  );
}
