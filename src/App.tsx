import React, { useState, useEffect, useRef, useCallback } from 'react';
import { SpaceCombatEngine } from './game/spaceCombatEngine';
import { StarbaseSiegeModeController } from './game/StarbaseSiegeModeController';
import { SHIP_CLASSES, MISSIONS, getShipAbilities } from './game/shipPresets';
import { PLAYABLE_SHIP_ARCHETYPES } from './game/ShipArchetypeDefinitions';
import { SIDE_KEYS } from './game/shieldRecharge';
import { ShieldArcKey, ShipClass, ShipEntity, Mission, Weapon } from './types';
import { WeaponHardpoint } from './game/WeaponHardpoint';
import { ThreeCanvas } from './components/ThreeCanvas';
import { clock } from './components/raid/RaidHud';
import { FleetHud } from './components/fleet/FleetHud';
import { FleetResult } from './components/fleet/FleetResult';
import { FleetShips } from './components/fleet/FleetShips';
import { FleetTouch } from './components/fleet/FleetTouch';
import { buttonsOf } from './components/fleet/controls';
import { POWER } from './components/fleet/parts';
import { useHelm } from './components/useHelm';
import { MissionSelectModal } from './components/MissionSelectModal';
import { BossRaidModeController, RaidRole } from './game/BossRaidModeController';
import { RaidScreen } from './components/raid/RaidScreen';
import { RAIDS } from './components/raid/raids';
import { CombatTest } from './components/zone/CombatTest';
import { HuntingZone } from './components/zone/HuntingZone';
import { DuelResult } from './components/duel/DuelResult';
import { DuelSetup } from './components/duel/DuelSetup';
import { DuelRecord, loadDuel, saveDuel } from './components/duel/duelRecord';
import { Duel } from './game/duel/Duel';
import type { LoadoutId } from './game/duel/duelData';
import { soundManager } from './audio/soundManager';

export default function App() {
  const [currentShipClass, setCurrentShipClass] = useState<ShipClass>(PLAYABLE_SHIP_ARCHETYPES.vanguard_brawler);
  const [currentMission, setCurrentMission] = useState<Mission>(() => {
    // ?duel, ?storm, ?sun, ?zone and ?test open the duel, a raid, the hunting zone or the combat test, and so does the published page (see scripts/build-page.mjs)
    const asked = new URLSearchParams(window.location.search);
    const start = ['duel', 'storm', 'sun', 'zone', 'test'].find((name) => asked.has(name)) ?? document.documentElement.dataset.start;
    return MISSIONS.find((m) => (start === 'duel' ? m.isDuel : start === 'storm' ? m.raid === 'singingStorm' : start === 'sun' ? m.raid === 'hollowSun' : start === 'zone' ? m.isHuntingZone : start === 'test' ? m.isCombatTest : m.isBossRaidMode)) ?? MISSIONS[0];
  });
  const [raidRole, setRaidRole] = useState<RaidRole>('tank');

  // Modal dialogs
  const [showHangar, setShowHangar] = useState(!!currentMission.isDuel);
  const [showMissions, setShowMissions] = useState(false);

  // Settings & Responsive Detection
  const [cameraMode, setCameraMode] = useState<'follow' | 'target' | 'isometric'>('follow');
  const [isMuted, setIsMuted] = useState(false);
  const [autoFire, setAutoFire] = useState(false);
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

        // Keep the raid lane and the space around the boss, where the Dragoon attacks from, free of asteroids
        engine.asteroids = engine.asteroids.filter(
          (a) =>
            (Math.abs(a.position.x) > 55 || a.position.z < -25 || a.position.z > 140) &&
            Math.hypot(a.position.x - bossShip.position.x, a.position.z - bossShip.position.z) > 90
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
    else if (!currentMission.isHuntingZone && !currentMission.isCombatTest && !currentMission.raid) initEngine(currentShipClass, currentMission, raidRole);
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

  // Redraws the display and fires the guns
  useEffect(() => {
    const interval = setInterval(() => {
      setTick((t) => t + 1);

      const engine = engineRef.current;
      if (!engine) return;

      // Raid: when your ship goes down you carry on in a surviving one
      const survivor = engine.player.isDestroyed ? engine.bossRaidController?.getSurvivors()[0] : undefined;
      if (survivor) handleTakeControlOfShip(survivor.id);
      if (engine.player.isDestroyed || engine.paused || engine.duel) return; // in the duel the guns fire by themselves

      const player = engine.player;
      // Auto fire logic (supports healing beams even without hostile lock)
      if (autoFire) {
        const target = player.targetId
          ? engine.enemies.find((e) => e.id === player.targetId && !e.isDestroyed)
          : undefined;
        player.weapons.forEach((w, idx) => {
          const isHeal = w.isHealShield || w.isHealHull || w.type === 'shield_transfer_beam' || w.type === 'hull_repair_beam';
          if (w.currentCooldown <= 0 && (isHeal || target)) {
            engine.fireWeapon(player, idx, target);
          }
        });
      }
    }, 33);

    return () => clearInterval(interval);
  }, [autoFire, handleTakeControlOfShip]);

  const engineNow = engineRef.current;
  useHelm(engineNow, !!engineNow && !showHangar && !showMissions);

  // Weapons, abilities, power and shields. The keys that fly the ship are in useHelm.ts
  useEffect(() => {
    const held = new Set<string>();
    const buttonFor = (engine: SpaceCombatEngine, key: string) => {
      const { player } = engine;
      const find = (target: ShipEntity | null) => buttonsOf(engine, target).find((b) => b.hotkey.replace('Hold ', '') === key);
      const target = engine.enemies.find((e) => e.id === player.targetId && !e.isDestroyed) ?? null;
      const button = find(target);
      if (!button || target || button.heals) return button;
      const nearest = engine.getSortedTargets(player)[0] ?? null;
      player.targetId = nearest?.id ?? null;
      return find(nearest);
    };
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      const engine = engineRef.current;
      if (engine?.paused && e.code === 'Escape') {
        setShowHangar(false);
        setShowMissions(false);
      }
      if (!engine || engine.player.isDestroyed || engine.paused) return;
      const { player } = engine;
      const first = !held.has(e.code);
      const side = SIDE_KEYS[e.code] ?? { Numpad8: 'front', Numpad2: 'back', Numpad4: 'port', Numpad6: 'starboard' }[e.code];
      const preset = !engine.duel && POWER[+e.code.replace('Digit', '') - 1]?.preset;
      const key = e.code === 'Space' ? (engine.duel ? 'E' : 'Space') : e.code.replace('Key', '');
      const ability = ['Space', 'E', 'T', 'Q', 'R', 'F', 'G'].includes(key);
      if (!side && !preset && !ability && !['Digit5', 'Numpad5', 'Tab', 'KeyH'].includes(e.code)) return;
      e.preventDefault();
      if (!first) return;
      held.add(e.code);
      if (side) engine.rechargeSide(side as ShieldArcKey);
      else if (preset) engine.setPowerPreset(player, preset);
      else if (ability) buttonFor(engine, key)?.onDown();
      else if (e.code === 'Tab' || e.code === 'KeyH') engine.cycleTarget(player);
      else engine.rechargeSide(null);
    };
    const release = (e: KeyboardEvent) => {
      held.delete(e.code);
      const engine = engineRef.current;
      if (e.code === 'KeyE' && engine?.player.plasmaCharge?.isCharging) buttonFor(engine, 'E')?.onUp?.();
    };
    const blur = () => held.clear();
    window.addEventListener('keydown', press);
    window.addEventListener('keyup', release);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', press);
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', blur);
    };
  }, []);

  const selectMission = (mission: Mission, role = raidRole) => {
    setCurrentMission(mission);
    setRaidRole(role);
    setShowHangar(!!mission.isDuel); // the duel starts with the choice of weapons
    if (mission.isDuel) startDuel(duelRecord);
    else if (mission.isHuntingZone || mission.isCombatTest || mission.raid) engineRef.current = null; // it runs its own engine
    else initEngine(currentShipClass, mission, role);
  };

  const raidKit = RAIDS.find((kit) => kit.id === currentMission.raid);
  if (raidKit) return <RaidScreen key={raidKit.id} kit={raidKit} mission={currentMission} onSelectMission={selectMission} />;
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
        onSelectShip={(id) => (player.targetId = id)}
        cornerClass={useCompactHud ? 'top-[160px] right-2 max-sm:top-[256px]' : 'bottom-[222px] right-3'}
      />

      <Hud
        engine={engine}
        mission={currentMission}
        target={targetEnemy}
        autoFire={autoFire}
        cameraMode={cameraMode}
        isMuted={isMuted}
        onAutoFire={() => setAutoFire(!autoFire)}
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
            : raid ? `The Omega Leviathan had ${Math.ceil((raid.bossShip.hull / raid.bossShip.maxHull) * 100)}% of its hull left. Block every beam, break its shield generators and put out fires fast.`
              : 'Keep your strongest shield side towards the enemy. Turn a worn side away and let it recharge: the arrow keys choose which one.'}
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
