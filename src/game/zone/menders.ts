/**
 * How a Mender Drone fights. It holds still and repairs one friend through a line that can be seen. A ship that flies
 * through the line cuts it: the repair goes to the weakest shield of that ship, and the drone is shorted out.
 * The drone stays on the far side of its prey, so that the line always runs past it within reach.
 */
import { soundManager } from '../../audio/soundManager';
import type { BeamEffect, ShipEntity } from '../../types';
import { DirectionalShieldSystem } from '../DirectionalShieldSystem';
import type { SpaceCombatEngine } from '../spaceCombatEngine';
import type { HuntingZoneController, Pilot } from './HuntingZoneController';
import { isDown } from './parts';
import { burnOut, drifting } from './zoneShips';

const COLOR = '#ffd166';
type Spot = { x: number; z: number };
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const gap = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** The repair line of a drone. */
export interface Link {
  /** Whom it repairs. */
  to: ShipEntity;
  left: number;
  /** Seconds that each ship has been in the line. */
  touched: Map<string, number>;
  beam: BeamEffect;
}

/** How far a spot is from the line between two others. Beyond the ends of the line it is far away. */
export function offLine(at: Spot, from: Spot, to: Spot): number {
  const long = gap(from, to) || 1;
  const x = (to.x - from.x) / long;
  const z = (to.z - from.z) / long;
  const along = (at.x - from.x) * x + (at.z - from.z) * z;
  return along < 0 || along > long ? Infinity : Math.abs((at.x - from.x) * z - (at.z - from.z) * x);
}

export function flyMender(zone: HuntingZoneController, dt: number, engine: SpaceCombatEngine, ship: ShipEntity, prey: Pilot, power: number) {
  const mob = ship.mob!;
  const { def } = mob;
  const mend = def.mend!;
  if (drifting(ship, dt)) return;

  const { link } = mob;
  if (link) {
    link.left -= dt;
    const { to } = link;
    if (link.left <= 0 || to.isDestroyed || to.mob!.mode !== 'fight' || gap(to.position, ship.position) > mend.reach * 1.3) return unlink(ship, mend.rest);
    zone.steer(ship, to.position, 0);
    repair(to, mend.heal * power * dt);
    // The beam lives as long as somebody keeps it going
    link.beam.sourcePos = { ...ship.position };
    link.beam.targetPos = { ...to.position };
    link.beam.duration += dt;
    link.beam.maxDuration += dt;
    for (const pilot of zone.pilots) {
      const { id, position, isDestroyed } = pilot.ship;
      const inside = !isDestroyed && offLine(position, ship.position, to.position) < mend.wide;
      const seconds = inside ? (link.touched.get(id) ?? 0) + dt : 0;
      link.touched.set(id, seconds);
      if (seconds > mend.touch) return cut(zone, engine, ship, pilot);
    }
    return;
  }

  const [friend] = zone.mobs
    .filter((m) => !m.isDestroyed && m.mob!.prey === mob.prey && m.mob!.mode === 'fight' && !m.mob!.def.mend)
    .sort((a, b) => a.hull / a.maxHull - b.hull / b.maxHull);
  // With nobody left to repair it gives up
  if (!friend) {
    ship.targetSpeed = 0;
    ship.targetAngularVelocity = 0;
    return;
  }
  const { position: at } = prey.ship;
  const bearing = (to: Spot) => Math.atan2(to.x - at.x, to.z - at.z);
  const now = bearing(ship.position);
  const place = bearing(friend.position) + mend.across * (wrap(now - bearing(friend.position)) < 0 ? -1 : 1);
  const off = wrap(place - now);
  // Around its prey, never through it
  const next = now + Math.max(-0.7, Math.min(0.7, off));
  const spot = { x: at.x + Math.sin(next) * def.distance, z: at.z + Math.cos(next) * def.distance };
  zone.steer(ship, spot, Math.min(def.speed, 2 + gap(spot, ship.position) * 0.8));
  zone.keepApart(dt, ship, mob);
  mob.castIn -= dt;
  const there = Math.abs(off) < 0.45 && gap(at, ship.position) < def.distance * 1.5;
  if (isDown(ship, 'weapons') || mob.castIn > (there ? 0 : -5) || friend.mob!.run || friend.hull > friend.maxHull * 0.97 || gap(friend.position, ship.position) > mend.reach) return;
  const beam: BeamEffect = {
    id: `mender_line_${ship.id}_${zone.time.toFixed(2)}`, shooterId: ship.id, targetId: friend.id, sourcePos: { ...ship.position },
    targetPos: { ...friend.position }, color: COLOR, thickness: 1.1, duration: 0.4, maxDuration: 0.4, style: 'repair',
  };
  engine.beamEffects.push(beam);
  mob.link = { to: friend, left: mend.time, touched: new Map(), beam };
}

export function unlink(ship: ShipEntity, rest: number) {
  ship.mob!.link = null;
  ship.mob!.castIn = rest;
}

/** First the hull, then what is left of its shields. */
function repair(ship: ShipEntity, amount: number) {
  if (ship.hull < ship.maxHull) ship.hull = Math.min(ship.maxHull, ship.hull + amount);
  else if (ship.mob!.vent <= 0 && !isDown(ship, 'shields')) DirectionalShieldSystem.restoreShields(ship, amount);
}

/** Somebody flew through the line. */
function cut(zone: HuntingZoneController, engine: SpaceCombatEngine, ship: ShipEntity, pilot: Pilot) {
  const { feeds, spent, rest } = ship.mob!.def.mend!;
  const { shields, position } = pilot.ship;
  const [weakest] = Object.values(shields).sort((a, b) => a.current / a.max - b.current / b.max);
  const gain = Math.min(weakest.max - weakest.current, weakest.max * feeds);
  weakest.current += gain;
  unlink(ship, rest * 0.5);
  burnOut(ship, spent);
  zone.provoke(ship, pilot, 1);
  engine.emitEffect({ kind: 'sparks', position: { ...ship.position }, color: COLOR, count: 22, surface: 'energy' });
  engine.emitEffect({ kind: 'bloom', position: { ...position }, color: '#5ff0a8', size: 4 });
  if (pilot !== zone.player) return;
  soundManager.playInterrupted();
  zone.say({ ...position, y: 4 }, gain >= 1 ? `Line cut! +${Math.round(gain)} shield` : 'Line cut!', 'crit', '#8fffc0');
}
