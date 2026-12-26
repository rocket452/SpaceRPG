import { soundManager } from '../../audio/soundManager';
import type { ShipEntity } from '../../types';
import type { ZoneShip } from '../zone/zoneData';
import { bearing, coreOf, gap, gapTo, type Spot } from './craft';
import type { Hero } from './heroes';
import { PASSIVE } from './passives';
import type { WarController } from './WarController';

export const OSPREY: ZoneShip = {
  classId: 'carrier_osprey', title: 'Osprey', role: 'Carrier',
  pitch: 'Direct two drone squadrons from behind the front line.',
  hull: 530, shield: 112, ranges: 50, weapons: {},
  skill: { name: 'Interceptors', hint: 'E assigns Alpha. Shift + E recalls it.' },
  special: { ability: 'bombing_run', name: 'Bombers', hint: 'Hold Q to rotate the approach. Shift + Q recalls Bravo.', cooldown: 0 },
};

export const AIR = {
  reach: 160, leash: 200,
  fighters: { hp: 65, shield: 25, speed: 32, range: 18, reload: 2, repair: 4, build: 18 },
  bombers: { hp: 110, shield: 40, speed: 21, range: 35, reload: 10, repair: 6, build: 30 },
};
type Wing = 'fighters' | 'bombers';
type State = 'docked' | 'out' | 'returning' | 'lost';
interface Drone extends Spot {
  state: State;
  reserve: boolean;
  heading: number;
  hp: number;
  shield: number;
  maxShield: number;
  reload: number;
  service: number;
  exit?: Spot;
  flash: number;
  shot?: Spot;
}
interface Flight {
  kind: Wing;
  planes: Drone[];
  target?: ShipEntity;
  heading: number;
}

const offset = (at: Spot, way: number, distance: number): Spot =>
  ({ x: at.x + Math.sin(way) * distance, z: at.z + Math.cos(way) * distance });
const flying = (p: Drone) => p.state === 'out' || p.state === 'returning';

export class Hangar {
  readonly alpha: Flight = { kind: 'fighters', planes: [], heading: 0 };
  readonly bravo: Flight = { kind: 'bombers', planes: [], heading: 0 };
  readonly flights = [this.alpha, this.bravo];
  readonly queue: Drone[] = [];
  aim?: { target: ShipEntity; heading: number; held: number };
  losses = 0;
  sorties = 0;
  damage = 0;
  private clock = 0;
  private defence = 0;
  private orders = 0;

  constructor(readonly war: WarController, readonly hero: Hero) { this.fit(); }
  get active() { return this.hero.ult.left; }
  get reach() { return (AIR.reach + this.hero.effects.antenna) * (this.active ? 1.5 : 1); }
  get leash() { return (AIR.leash + this.hero.effects.antenna) * (this.active ? 1.5 : 1); }
  get power() { return 1 + PASSIVE.deck.damage[this.hero.ranks.passive]; }
  get rebuild() { return (1 - PASSIVE.deck.replace[this.hero.ranks.passive]) / (1 + this.hero.effects.fabricator); }

  private make(kind: Wing, reserve = false): Drone {
    const { hp, shield } = AIR[kind];
    const maxShield = shield * (1 + this.hero.effects.matrix);
    return { x: 0, z: 0, state: 'docked', hp, shield: maxShield, maxShield, heading: 0, reserve, reload: 0, service: 0, flash: 0 };
  }

  /** Refit without replacing survivors or clearing their weapon clocks. */
  fit() {
    const { ranks, effects } = this.hero;
    const capacity = Math.min(6, 3 + ranks.skill) + effects.hangars;
    const bombers = ranks.special >= 3 ? 3 : 2;
    for (const f of this.flights) {
      const count = f === this.alpha ? capacity : bombers;
      const regular = f.planes.filter(p => !p.reserve);
      while (regular.length < count) {
        const p = this.make(f.kind);
        f.planes.push(p);
        regular.push(p);
      }
      for (const p of regular.slice(count)) {
        f.planes.splice(f.planes.indexOf(p), 1);
        if (this.queue.includes(p)) this.queue.splice(this.queue.indexOf(p), 1);
      }
      for (const p of f.planes) {
        const max = AIR[f.kind].shield * (1 + effects.matrix);
        if (p.maxShield !== max) {
          p.shield *= max / p.maxShield;
          p.maxShield = max;
        }
      }
    }
  }

  private fail(text: string) {
    if (this.hero === this.war.player) this.war.say(this.hero.ship.position, text, 'note');
    return false;
  }

  private mark(range = this.reach) {
    const { ship, side } = this.hero;
    const target = this.war.find(ship.targetId);
    if (!target || target.team === ship.team || !this.war.canSee(side, target)) this.fail('Pick an enemy with Tab');
    else if (gapTo(target, ship.position) > range) this.fail(`Fly within ${range} m`);
    else return target;
  }

  beginAim() {
    this.aim = undefined;
    const target = this.mark();
    if (target && !this.hero.ship.isDestroyed) this.aim = { target, heading: bearing(this.hero.ship.position, target.position), held: 0 };
  }
  releaseAim() {
    const aim = this.aim;
    this.aim = undefined;
    if (aim && aim.target.id === this.hero.ship.targetId) this.launch('bombers', aim.heading);
  }

  launch(kind: Wing, heading?: number) {
    const { ship } = this.hero;
    if (ship.isDestroyed || this.war.result) return false;
    const target = this.mark();
    if (!target) return false;
    const f = kind === 'fighters' ? this.alpha : this.bravo;
    if (f.planes.some(p => p.state === 'out' && gap(p, ship.position) > this.reach))
      return this.fail('Wing beyond command range. Move closer or recall');
    if (!f.planes.some(p => p.state === 'out' || (p.state === 'docked' && !p.service)))
      return this.fail('Squadron returning or under repair');
    this.dispatch(f, target, heading ?? bearing(ship.position, target.position));
    if (this.hero === this.war.player) soundManager.playTorpedoLaunch(kind === 'bombers');
    return true;
  }

  private dispatch(f: Flight, target: ShipEntity, heading: number, reservesOnly = false) {
    const { ship } = this.hero;
    f.target = target;
    f.heading = heading;
    let launched = false;
    for (const [i, p] of f.planes.entries()) {
      if (reservesOnly && !p.reserve) continue;
      if (p.state !== 'docked' || p.service) continue;
      Object.assign(p, offset(ship.position, ship.rotation.y + Math.PI / 2, (i % 2 ? -1 : 1) * (2 + i * 0.4)));
      p.state = 'out';
      p.exit = undefined;
      launched = true;
    }
    if (launched) {
      this.sorties++;
      this.war.flash({ kind: 'bloom', position: { ...ship.position }, size: 3, color: '#76ecff' });
    }
  }

  deploy() {
    const mark = this.mark(this.reach * 1.5);
    if (!mark) return false;
    for (const f of this.flights) {
      for (let i = 0; i < (f === this.alpha ? 4 : 2); i++) f.planes.push(this.make(f.kind, true));
      const target = f.target ?? mark;
      this.dispatch(f, target, f.target ? f.heading : bearing(this.hero.ship.position, target.position), true);
    }
    return true;
  }

  recall(kind?: Wing) {
    if (kind !== 'fighters') this.aim = undefined;
    for (const f of this.flights) if (!kind || f.kind === kind) {
      f.target = undefined;
      for (const p of f.planes) if (p.state === 'out') p.state = 'returning';
    }
  }

  *airborne() {
    for (const f of this.flights) for (const p of f.planes) if (flying(p)) yield p;
  }

  lose() {
    this.aim = undefined;
    for (const f of this.flights) {
      this.losses += f.planes.filter(flying).length;
      f.planes = [];
      f.target = undefined;
    }
    this.queue.length = 0;
  }

  private hurt(f: Flight, p: Drone, hit: number) {
    if (!flying(p)) return;
    if (f === this.alpha && this.hero.ranks.skill === 4) hit *= 0.75;
    p.hp -= Math.max(0, hit - p.shield);
    p.shield = Math.max(0, p.shield - hit);
    if (p.hp > 0) return;
    this.losses++;
    p.state = 'lost';
    if (!p.reserve) {
      p.service = AIR[f.kind].build * this.rebuild;
      this.queue.push(p);
    }
    this.war.flash({ kind: 'bloom', position: { x: p.x, z: p.z, y: 3 }, size: 3, color: '#ff9f52' });
  }

  /** A flak burst hits a cluster once per gun, even across both wings. */
  blast(at: Spot, radius: number, damage: number) {
    for (const wing of this.flights) for (const p of wing.planes)
      if (gap(at, p) < radius) this.hurt(wing, p, damage);
  }

  private pointDefence() {
    const bursts = new Set<string>();
    for (const f of this.flights) for (const p of f.planes) {
      if (!flying(p)) continue;
      for (const s of this.war.foesNear(this.hero.side, p, 46, 'all')) {
        if (s.craft?.kind === 'flak') {
          if (bursts.has(s.id) || s.craft.built < 1 || s.craft.muted > 0) continue;
          bursts.add(s.id);
          this.war.flash({ kind: 'bloom', position: { x: p.x, z: p.z, y: 4 }, size: 6, color: '#ff7956' });
          this.blast(p, 11, 9);
        } else if (gap(p, s.position) < 28 && s.craft?.kind !== 'tender' &&
          (!s.mob || s === f.target || s.mob.mode === 'fight') && this.war.mightOf(s) > 0) {
          this.hurt(f, p, s.craft?.kind === 'turret' ? 6 : 3);
        }
        if (!flying(p)) break;
      }
    }
  }

  private intercept(p: Drone) {
    for (const enemy of this.war.heroes) {
      if (enemy.side === this.hero.side || !enemy.air) continue;
      for (const wing of enemy.air.flights) for (const other of wing.planes) {
        if (!flying(other) || gap(p, other) > AIR.fighters.range) continue;
        enemy.air.hurt(wing, other, 18);
        p.shot = other;
        p.flash = 0.16;
        p.reload = AIR.fighters.reload;
        return true;
      }
    }
    return false;
  }

  private fire(f: Flight, p: Drone, target: ShipEntity) {
    const { ranks, effects, ship } = this.hero;
    const bomb = f === this.bravo;
    let damage = bomb ? (ranks.special >= 2 ? 110 : 85) : (ranks.skill >= 4 ? 16 : 12);
    if (target.craft?.station) damage *= bomb ? 1.35 * (1 + effects.heavy) : 0.45;
    if (target.id === ship.targetId) damage *= 1 + effects.network;
    damage *= this.power;
    p.flash = bomb ? 0.32 : 0.16;
    p.shot = target.position;
    p.reload = AIR[f.kind].reload;
    if (bomb) {
      p.exit = offset(target.position, f.heading, 45);
      this.war.flash({ kind: 'bloom', position: { ...target.position }, size: 5, color: '#ffc15b' });
    }
    this.damage += this.war.hit(this.hero, target, damage, bomb && ranks.special === 4 ? 'piercing_bomb' : 'aircraft', undefined, 0.2, undefined, p);
  }

  /** A computer captain leaves wounded wings in the hangar until repaired. */
  pilot() {
    if (this.clock < this.orders) return;
    this.orders = this.clock + 1;
    for (const f of this.flights) {
      if (f.planes.some(p => p.state === 'out' && p.hp < AIR[f.kind].hp * 0.35)) this.recall(f.kind);
      else if (f.target?.id !== this.hero.ship.targetId || f.planes.some(p => p.state === 'docked' && !p.service)) this.launch(f.kind);
    }
  }

  update(dt: number) {
    const { ship, side, effects } = this.hero;
    this.clock += dt;
    if (!this.alpha.planes.length) this.fit();
    if (this.aim) {
      if (this.aim.target.id !== ship.targetId || this.aim.target.isDestroyed) this.aim = undefined;
      else if ((this.aim.held += dt) > 0.25) this.aim.heading += dt * Math.PI / 2;
    }
    for (const p of this.queue.slice(0, 2)) {
      p.service = Math.max(0, p.service - dt);
      if (!p.service) {
        const kind = this.alpha.planes.includes(p) ? 'fighters' : 'bombers';
        Object.assign(p, this.make(kind));
        this.queue.splice(this.queue.indexOf(p), 1);
      }
    }
    if ((this.defence -= dt) <= 0) {
      this.defence += 0.5;
      this.pointDefence();
    }
    for (const f of this.flights) {
      if (f.target && !this.war.canSee(side, f.target)) f.target = undefined;
      if (f.target && gap(ship.position, f.target.position) > this.leash) this.recall(f.kind);
      const spec = AIR[f.kind];
      const bomb = f === this.bravo;
      for (const [i, p] of f.planes.entries()) {
        if (p.state === 'lost') continue;
        p.reload = Math.max(0, p.reload - dt * (this.active ? 1.3 : 1));
        p.flash = Math.max(0, p.flash - dt);
        if (p.state === 'docked') {
          if (p.service) {
            p.service = Math.max(0, p.service - dt * (1 + effects.nanites));
            if (!p.service) { p.hp = spec.hp; p.shield = p.maxShield; }
          }
          continue;
        }
        if ((p.reserve && !this.active) || gap(p, ship.position) > this.leash) p.state = 'returning';
        const returning = p.state === 'returning';
        const target = f.target;
        const orbit = this.clock * (bomb ? 0.65 : 1.65) + i * 2 * Math.PI / f.planes.length;
        let goal: Spot = ship.position;
        if (!returning) {
          if (!target || !bomb) goal = offset(target?.position ?? ship.position, orbit, target ? 13 : bomb ? 24 : 16);
          else if (p.exit && gap(p, p.exit) > 3) goal = p.exit;
          else {
            p.exit = undefined;
            const lane = offset(target.position, f.heading + Math.PI / 2, (i - (f.planes.length - 1) / 2) * 4);
            const staging = offset(lane, f.heading, -30);
            goal = p.reload > 2 ? offset(target.position, orbit, 39) : staging;
            if (!p.reload && gap(p, staging) < 5 && gap(p, target.position) <= spec.range) this.fire(f, p, target);
          }
        }
        if (!bomb && !returning && !p.reload && !this.intercept(p) && target && gap(p, target.position) <= spec.range)
          this.fire(f, p, target);
        const distance = gap(p, goal);
        const speed = spec.speed * (1 + effects.fuel) * (this.active ? 1.25 : 1);
        p.heading = bearing(p, goal);
        const travel = Math.min(distance, dt * speed);
        p.x += travel * Math.sin(p.heading);
        p.z += travel * Math.cos(p.heading);
        if (returning && distance < 5) {
          p.state = 'docked';
          if (p.hp < spec.hp || p.shield < p.maxShield) p.service = spec.repair;
        }
      }
      if (!this.active && f.planes.some(p => p.reserve && !flying(p))) f.planes = f.planes.filter(p => !p.reserve || flying(p));
      if (!f.planes.some(p => p.state === 'out')) f.target = undefined;
    }
  }
}
