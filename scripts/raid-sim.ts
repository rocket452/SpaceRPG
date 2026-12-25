/**
 * Plays the boss raid without graphics to check its balance.
 *
 *   npx tsx scripts/raid-sim.ts [runs] [autopilot|tank|dps|support]
 *
 * "autopilot" lets the computer fly all three ships. The other rows leave one ship
 * in the hands of a player who does nothing: every one of those should be a defeat.
 */
import { BossRaidModeController, RaidRole } from '../src/game/BossRaidModeController';
import { PLAYABLE_SHIP_ARCHETYPES as SHIPS } from '../src/game/ShipArchetypeDefinitions';
import { SpaceCombatEngine } from '../src/game/spaceCombatEngine';
import { getShipAbilities } from '../src/game/shipPresets';
import { ShipClass, ShipEntity } from '../src/types';

(globalThis as any).window ??= {}; // the sound manager looks for an audio context

const STEP = 1 / 60;
const TIME_LIMIT = 900;

function ship(id: string, shipClass: ShipClass, x: number, z: number, heading: number, team: 'alpha' | 'beta'): ShipEntity {
  const arc = () => ({ current: shipClass.maxShieldPerArc, max: shipClass.maxShieldPerArc });
  return {
    id,
    name: shipClass.name,
    isPlayer: false,
    team,
    faction: shipClass.faction,
    shipClass,
    position: { x, y: 0, z },
    rotation: { x: 0, y: heading, z: 0 },
    speed: 0,
    targetSpeed: 0,
    hull: shipClass.maxHull,
    maxHull: shipClass.maxHull,
    shields: { front: arc(), starboard: arc(), back: arc(), port: arc() },
    subsystems: { weapons: 100, shields: 100, engines: 100, auxiliary: 100 },
    power: { ...shipClass.defaultPower },
    powerPreset: 'balanced',
    weapons: shipClass.weaponSlots.map((w) => ({ ...w, currentCooldown: 0 })),
    abilities: getShipAbilities(shipClass),
    targetId: null,
    targetedSubsystem: null,
    isDestroyed: false,
  };
}

const health = (s: ShipEntity) => s.hull + Object.values(s.shields).reduce((sum, a) => sum + a.current, 0);
const percent = (v: number) => `${Math.round(v * 100)}%`;

function play(idle: RaidRole | null) {
  const party = {
    tank: ship('tank', SHIPS.vanguard_brawler, 0, 54, 0, 'alpha'),
    dps: ship('dps', SHIPS.vector_dragoon, -55, 52, 0.7, 'alpha'),
    support: ship('support', SHIPS.sanctuary_support, 0, 22, 0, 'alpha'),
  };
  const boss = ship('boss', SHIPS.omega_leviathan_boss, 0, 110, Math.PI, 'beta');
  const player = party[idle ?? 'tank'];
  player.isPlayer = idle !== null; // the raid flies every ship that is not a player's
  const engine = new SpaceCombatEngine(player, [...Object.values(party), boss].filter((s) => s !== player));
  const raid = new BossRaidModeController(party.tank, party.dps, party.support, boss);
  engine.bossRaidController = raid;
  engine.enemies.push(...raid.generators.map((g) => g.ship));
  engine.asteroids = [];

  const dealt: Record<string, number> = { tank: 0, dps: 0, support: 0 };
  const beams = { blocked: 0, support: 0, dps: 0, tank: 0 };
  const applyDamage = engine.applyDamage.bind(engine);
  engine.applyDamage = (shooter, target, damage, type, ...rest) => {
    const before = health(target);
    applyDamage(shooter, target, damage, type, ...rest);
    if (target === boss && shooter.id in dealt) dealt[shooter.id] += before - health(target);
    if (type === 'obliteration_beam') beams[raid.targetedAttack.isIntercepted ? 'blocked' : (target.id as RaidRole)]++;
  };

  const lowest: Record<string, number> = { tank: 1, dps: 1, support: 1 };
  const lost: string[] = [];
  let time = 0;
  let broken = 0;
  let fires = 0;
  let hadFire = false;
  let peakBeam = 1;
  const states = raid.generators.map(() => 'online');
  while (time < TIME_LIMIT && raid.matchResult === 'in_progress') {
    engine.update(STEP);
    time += STEP;
    peakBeam = Math.max(peakBeam, raid.beamPower);
    if (raid.fire && !hadFire) fires++;
    hadFire = !!raid.fire;
    raid.generators.forEach((g, i) => {
      if (g.state === 'open' && states[i] !== 'open') broken++;
      states[i] = g.state;
    });
    for (const s of Object.values(party)) {
      lowest[s.id] = Math.min(lowest[s.id], s.hull / s.maxHull);
      if (s.isDestroyed && !lost.some((l) => l.startsWith(s.id))) lost.push(`${s.id}@${Math.round(time)}s`);
    }
  }

  const total = dealt.tank + dealt.dps + dealt.support || 1;
  return {
    idle: idle ?? 'autopilot',
    result: raid.matchResult,
    seconds: Math.round(time),
    'boss hull': percent(boss.hull / boss.maxHull),
    'damage t/d/s': [dealt.tank, dealt.dps, dealt.support].map((d) => percent(d / total)).join(' '),
    'lowest hull t/d/s': [lowest.tank, lowest.dps, lowest.support].map(percent).join(' '),
    lost: lost.join(' ') || '-',
    'beams blocked': `${beams.blocked}/${beams.blocked + beams.dps + beams.support + beams.tank}`,
    'peak beam': percent(peakBeam),
    broken,
    fires,
  };
}

const runs = Number(process.argv[2]) || 3;
const only = process.argv[3];
const roles: (RaidRole | null)[] = [null, 'tank', 'dps', 'support'];
console.table(
  roles
    .filter((role) => !only || only === (role ?? 'autopilot'))
    .flatMap((role) => Array.from({ length: runs }, () => play(role)))
);
