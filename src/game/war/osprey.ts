import { soundManager } from '../../audio/soundManager';
import type { ShipEntity } from '../../types';
import type { ZoneShip } from '../zone/zoneData';
import { bearing, gap, type Spot } from './craft';
import type { Hero } from './heroes';
import { PASSIVE } from './passives';
import type { WarController } from './WarController';

export const OSPREY: ZoneShip = {
  classId: 'carrier_osprey', title: 'Osprey', role: 'Carrier',
  pitch: 'Dispatch two squadrons from behind the front line.',
  hull: 530, shield: 112, ranges: 50, weapons: {},
  skill: { name: 'Fighter Strike', hint: 'Fighters pursue your target' },
  special: { ability: 'bombing_run', name: 'Bombing Run', hint: 'Bomb a line through the target', cooldown: 12 },
};
export const AIR = {
  reach: 145, shot: 5.4, bombs: [0, 125, 190, 255, 320], lane: 0.4, rebuild: 18,
};
interface Plane extends Spot {
  heading: number;
  hp: number;
  deck: number;
  fire: number;
  delay: number;
  home: boolean;
  flash: number;
}
interface Flight {
  target: ShipEntity;
  planes: Plane[];
  bombing: boolean;
  reserve: boolean;
  left: number;
  mark: Spot;
  heading: number;
  damage: number;
  dropped: Set<string>;
}
type Strike = (target: ShipEntity, damage: number, from: Spot) => void;

/** Two reusable decks. Each lost aircraft ties up its deck for part of a rebuild. */
export class Hangar {
  flights: Flight[] = [];
  repairs: number[] = [];
  fighterWait = 0;
  bombWait = 0;
  losses = 0;
  sorties = 0;

  constructor(readonly war: WarController, readonly hero: Hero, private strike: Strike) {}
  /** Seconds that a Full Deployment still lasts. */
  get active() { return this.hero.ult.left; }
  get ready() { return 2 - this.repairs.length - this.flights.filter((f) => !f.reserve).length; }
  get fighterTime() { return 7 * (1 - this.hero.effects.cool); }
  get bombTime() { return OSPREY.special.cooldown * (1 - this.hero.effects.cool); }
  get rebuild() { return AIR.rebuild * (1 - PASSIVE.deck.replace[this.hero.ranks.passive]); }
  get power() { return 1 + PASSIVE.deck.damage[this.hero.ranks.passive]; }

  private fail(text: string) {
    if (this.war.player === this.hero) this.war.say(this.hero.ship.position, text, 'note');
    return false;
  }

  /** The enemy that aircraft would go for, or null after saying what is in the way. */
  private mark(): ShipEntity | null {
    const { ship, side } = this.hero;
    const target = this.war.find(ship.targetId);
    if (!target || target.isDestroyed || target.team === ship.team || !this.war.canSee(side, target)) this.fail('Pick an enemy with Tab');
    else if (gap(ship.position, target.position) > AIR.reach) this.fail(`Fly within ${AIR.reach} m`);
    else return target;
    return null;
  }

  launch(kind: 'fighters' | 'bombers') {
    const { ship } = this.hero;
    if (ship.isDestroyed || this.war.result) return false;
    if ((kind === 'fighters' ? this.fighterWait : this.bombWait) > 0) return false;
    if (!this.ready) return this.fail('Both decks busy. T recalls aircraft');
    const target = this.mark();
    if (!target) return false;
    if (kind === 'fighters') this.fighterWait = this.fighterTime;
    else this.bombWait = this.bombTime;
    this.dispatch(target, kind === 'bombers', 0);
    if (this.war.player === this.hero) soundManager.playTorpedoLaunch(kind === 'bombers');
    this.war.flash({ kind: 'bloom', position: { ...ship.position }, size: 3, color: '#76ecff' });
    return true;
  }
  /** Full Deployment, its ultimate: two flights that need no deck. */
  deploy(seconds: number) {
    const target = this.mark();
    if (!target) return false;
    this.dispatch(target, false, seconds);
    this.dispatch(target, false, seconds);
    return true;
  }

  private dispatch(target: ShipEntity, bombing: boolean, reserve: number) {
    const { ship, ranks } = this.hero;
    const heading = bearing(ship.position, target.position);
    const deck = ++this.sorties % 2 ? 2.25 : -2.25;
    const planes = Array.from({ length: bombing ? 3 : 2 + ranks.skill }, (_, i) => ({
      x: ship.position.x + Math.cos(ship.rotation.y) * deck, z: ship.position.z - Math.sin(ship.rotation.y) * deck,
      deck, heading: ship.rotation.y, hp: bombing ? 50 : 35, fire: 0, delay: 0.16 * i, home: false, flash: 0,
    }));
    this.flights.push({ target, planes, bombing, reserve: reserve > 0, heading, damage: AIR.bombs[ranks.special],
      mark: { ...target.position }, dropped: new Set(), left: reserve || 11 });
  }

  recall() {
    for (const flight of this.flights) {
      flight.left = 0;
      for (const plane of flight.planes) if (plane.delay > 0) plane.home = true;
    }
  }

  *airborne() {
    for (const flight of this.flights) for (const plane of flight.planes) {
      if (!plane.home && plane.hp > 0 && plane.delay <= 0) yield plane;
    }
  }

  lose() {
    for (const f of this.flights) this.losses += f.planes.filter((p) => !p.home && p.hp > 0).length;
    this.flights = [];
    this.repairs = [];
  }

  update(dt: number) {
    const { war, hero } = this;
    const { ship, side } = hero;
    this.fighterWait = Math.max(0, this.fighterWait - dt);
    this.bombWait = Math.max(0, this.bombWait - dt);
    this.repairs = this.repairs.map((r) => r - dt).filter((r) => r > 0);
    this.flights = this.flights.filter((flight) => {
      flight.left -= dt;
      const { target, planes, bombing, mark, heading } = flight;
      if (!bombing && flight.left > 0 && (!war.canSee(side, target) || gap(target.position, ship.position) > 220)) flight.left = 0;
      const dx = Math.sin(heading), dz = Math.cos(heading);
      for (const [i, p] of planes.entries()) {
        if (p.home || p.hp <= 0) continue;
        p.flash = Math.max(0, p.flash - dt);
        if (p.delay > 0) {
          p.x = ship.position.x + Math.cos(ship.rotation.y) * p.deck;
          p.z = ship.position.z - Math.sin(ship.rotation.y) * p.deck;
          p.delay -= dt;
          continue;
        }
        const returning = flight.left <= 0;
        const orbit = war.time * 1.6 + i * 2 * Math.PI / planes.length + (flight.reserve ? 1 : 0);
        const goal = returning ? ship.position : bombing
          ? { x: mark.x + dx * 26 + dz * (i - 1) * 6, z: mark.z + dz * 26 - dx * (i - 1) * 6 }
          : { x: target.position.x + 14 * Math.sin(orbit), z: target.position.z + 14 * Math.cos(orbit) };
        const distance = gap(p, goal);
        p.heading = bearing(p, goal);
        const travel = Math.min(distance, dt * (returning ? 65 : bombing ? 35 : 44));
        p.x += travel * Math.sin(p.heading);
        p.z += travel * Math.cos(p.heading);
        if (returning && distance < 5) {
          p.home = true;
          continue;
        }
        // Point defence is strongest over a massed fleet. Civilian ships have none.
        const nearby = war.foesNear(side, p, 27, 'all');
        const guns = nearby.filter((s) => s.craft?.kind !== 'tender' && (!s.mob || s === target || s.mob.mode === 'fight') && war.mightOf(s) > 0);
        p.hp -= dt * Math.min(20, guns.length * 4);
        if (p.hp <= 0) {
          this.losses++;
          war.flash({ kind: 'bloom', position: { ...p, y: 2 }, size: 3, color: '#ff9f52' });
          continue;
        }
        if (returning) continue;
        if (bombing) {
          // Each target can be hit once across the three parallel lanes. The line stays fixed at launch.
          const along = (p.x - mark.x) * dx + (p.z - mark.z) * dz;
          if (along >= -25) for (const foe of nearby) {
            if (flight.dropped.has(foe.id) || gap(foe.position, p) > 7 + (foe.craft?.station ? 6 : 0)) continue;
            flight.dropped.add(foe.id);
            war.flash({ kind: 'bloom', position: { ...foe.position }, size: 7, color: '#ffc15b' });
            this.strike(foe, flight.damage * this.power * (foe === target ? 1 : AIR.lane), p);
          }
        } else {
          p.fire -= dt * (this.active ? 2 : 1);
          if (p.fire <= 0 && gap(p, target.position) < 24 && !target.isDestroyed) {
            p.fire = 1.5;
            p.flash = 0.16;
            this.strike(target, AIR.shot * this.power, p);
          }
        }
      }
      if (bombing && planes.every((p) => p.hp <= 0 || (p.x - mark.x) * dx + (p.z - mark.z) * dz >= 25)) flight.left = Math.min(flight.left, 0);
      if (planes.some((p) => !p.home && p.hp > 0)) return true;
      if (!flight.reserve) {
        const lost = planes.filter((p) => p.hp <= 0).length;
        if (lost) this.repairs.push(this.rebuild * lost / planes.length);
      }
      return false;
    });
  }
}
